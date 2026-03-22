/**
 * FiveM Bridge — Standalone Socket.IO Microservice
 *
 * Handles all WebSocket communication between FiveM game servers and
 * the Softora Queue system. Runs on its own port (default 3001) so
 * FiveM servers can connect directly without going through Nginx.
 *
 * Communicates with the Next.js app via Redis pub/sub.
 */

import { createServer } from "node:http"
import { Server as SocketIOServer } from "socket.io"
import Redis from "ioredis"

const port = parseInt(process.env.FIVEM_BRIDGE_PORT || "3001", 10)

// --- Shared Prisma & Redis clients ---
let sharedPrisma = null
let sharedRedis = null

async function getSharedPrisma() {
    if (sharedPrisma) return sharedPrisma
    const m = await import("@prisma/client")
    if (!globalThis.__bridgePrismaClient) {
        globalThis.__bridgePrismaClient = new m.PrismaClient()
    }
    sharedPrisma = globalThis.__bridgePrismaClient
    return sharedPrisma
}

async function getSharedRedis() {
    if (sharedRedis) return sharedRedis
    const url = process.env.REDIS_URL || "redis://localhost:6379"
    if (!globalThis.__bridgeRedisClient) {
        globalThis.__bridgeRedisClient = new Redis(url, {
            maxRetriesPerRequest: 3,
            lazyConnect: true,
            enableReadyCheck: false,
        })
        globalThis.__bridgeRedisClient.connect().catch((err) => {
            console.error("[fivem-bridge] Redis connection failed:", err.message || err)
        })
    }
    sharedRedis = globalThis.__bridgeRedisClient
    return sharedRedis
}

/**
 * Collect matching Redis keys using scanStream (non-blocking).
 */
async function scanAndCollectKeys(redisClient, patterns) {
    const allKeys = []
    for (const pattern of patterns) {
        const keys = []
        const stream = redisClient.scanStream({ match: pattern, count: 200 })
        await new Promise((resolve, reject) => {
            stream.on("data", (batch) => keys.push(...batch))
            stream.on("end", resolve)
            stream.on("error", reject)
        })
        allKeys.push(...keys)
    }
    return allKeys
}

/**
 * Standalone server data wipe — clears all Redis queue keys, DB queue entries,
 * open player sessions, and sets the restart timestamp.
 */
async function fullClearServerData(serverId) {
    const redis = await getSharedRedis()
    if (redis) {
        try {
            const keysToDelete = [`queue:zset:${serverId}`, `queue:lock:${serverId}`]
            const scannedKeys = await scanAndCollectKeys(redis, [
                `queue:entry:${serverId}:*`,
                `queue:steam:${serverId}:*`,
                `queue:simulation:${serverId}`,
            ])
            keysToDelete.push(...scannedKeys)
            if (keysToDelete.length > 0) {
                const pipeline = redis.pipeline()
                for (const key of keysToDelete) pipeline.del(key)
                await pipeline.exec()
            }
            // Invalidate reconnect priority
            await redis.set(
                `server:restart:${serverId}`,
                Date.now().toString(),
                "EX",
                2 * 60 * 60
            )
        } catch (e) {
            console.error(`[fivem-bridge] Redis cleanup failed for ${serverId}:`, e.message || e)
        }
    }

    const prisma = await getSharedPrisma()
    if (prisma) {
        await prisma.queueEntry.deleteMany({ where: { serverId } })
        await prisma.playerSession.updateMany({
            where: { serverId, disconnectedAt: null },
            data: { disconnectedAt: new Date() },
        })
    }
}

// Redis pub/sub channel — same as lib/queue-events.ts
const PUBSUB_CHANNEL = "softora:queue:events"

/**
 * Publish an enriched queue event via Redis pub/sub.
 * The Next.js app subscribes to this channel and forwards to browser clients.
 */
async function publishEnrichedEvent(serverId, type, extraData = {}) {
    const redis = await getSharedRedis()
    const prisma = await getSharedPrisma()

    let playerCount = 0
    let queueCount = 0
    try {
        ;[playerCount, queueCount] = await Promise.all([
            prisma.playerSession.count({ where: { serverId, disconnectedAt: null } }),
            redis.zcard(`queue:zset:${serverId}`),
        ])
    } catch { /* use defaults */ }

    const status = extraData.status || undefined

    const event = {
        type,
        serverId,
        ...(Object.keys(extraData).length > 0 ? { data: extraData } : {}),
        payload: { playerCount, queueCount, ...(status ? { status } : {}) },
    }

    try {
        await redis.publish(PUBSUB_CHANNEL, JSON.stringify(event))
    } catch (e) {
        console.error(`[fivem-bridge] Failed to publish event:`, e.message || e)
    }
}

// --- HTTP Server ---
const httpServer = createServer((req, res) => {
    // Health check endpoint
    if (req.url === "/health") {
        res.writeHead(200, { "Content-Type": "application/json" })
        res.end(JSON.stringify({ status: "ok", service: "fivem-bridge" }))
        return
    }
    res.writeHead(404)
    res.end()
})

// --- Socket.IO Server ---
const io = new SocketIOServer(httpServer, {
    path: "/ws",
    transports: ["websocket", "polling"],
    cors: {
        origin: "*", // FiveM servers connect from any IP
        credentials: false,
    },
})

// --- Grace timers for FiveM disconnect detection ---
if (!globalThis.__fivemDisconnectTimers) {
    globalThis.__fivemDisconnectTimers = {}
}
const FIVEM_DISCONNECT_GRACE_MS = 3000

// --- /fivem Namespace ---
const fivemNs = io.of("/fivem")

// Auth middleware — verify API key and resolve server
fivemNs.use(async (socket, next) => {
    const apiKey = socket.handshake.auth?.apiKey
    if (!apiKey || typeof apiKey !== "string") {
        return next(new Error("Missing apiKey in auth"))
    }

    try {
        const prisma = await getSharedPrisma()
        const server = await prisma.server.findUnique({ where: { apiKey: apiKey.trim() } })
        if (!server) {
            return next(new Error("Invalid API key"))
        }

        socket.data.serverId = server.id
        socket.data.serverName = server.name
        socket.data.apiKey = apiKey.trim()
        next()
    } catch (err) {
        console.error("[fivem-bridge] Auth error:", err.message || err)
        return next(new Error("Auth failed"))
    }
})

fivemNs.on("connection", (socket) => {
    const { serverId, serverName } = socket.data
    console.log(`[fivem-bridge] Server "${serverName}" (${serverId}) connected`)

    // Cancel any pending disconnect grace timer
    if (globalThis.__fivemDisconnectTimers[serverId]) {
        clearTimeout(globalThis.__fivemDisconnectTimers[serverId])
        delete globalThis.__fivemDisconnectTimers[serverId]
    }

    // Join a room for this server so we can send targeted events
    socket.join(`fivem:${serverId}`)

    // ── fivem:heartbeat ──────────────────────────────────────────
    socket.on("fivem:heartbeat", async (data) => {
        try {
            const players = Array.isArray(data?.players) ? data.players : []

            const validPlayers = []
            for (const hex of players) {
                if (typeof hex === "string" && /^[0-9a-f]{1,20}$/i.test(hex.trim())) {
                    validPlayers.push(hex.trim().toLowerCase())
                }
            }

            const prisma = await getSharedPrisma()
            const redis = await getSharedRedis()

            // Refresh heartbeat timestamp
            const server = await prisma.server.findUnique({
                where: { id: serverId },
                select: { status: true, slots: true },
            })
            if (!server) return

            const shouldGoOnline = server.status === "offline"
            await prisma.server.update({
                where: { id: serverId },
                data: {
                    lastHeartbeatAt: new Date(),
                    ...(shouldGoOnline ? { status: "online" } : {}),
                },
            })

            if (shouldGoOnline) {
                await publishEnrichedEvent(serverId, "server:status", { status: "online" })
            }

            // Ghost detection — find open sessions not in the player list
            const openSessions = await prisma.playerSession.findMany({
                where: { serverId, disconnectedAt: null },
                select: { id: true, steamHex: true },
            })

            const connectedSet = new Set(validPlayers)
            const ghostSessionIds = []
            const ghostSteamHexes = []

            for (const session of openSessions) {
                if (!connectedSet.has(session.steamHex.toLowerCase())) {
                    ghostSessionIds.push(session.id)
                    ghostSteamHexes.push(session.steamHex)
                }
            }

            if (ghostSessionIds.length > 0) {
                await prisma.playerSession.updateMany({
                    where: { id: { in: ghostSessionIds } },
                    data: { disconnectedAt: new Date() },
                })

                // Clean up Redis entries for ghosts
                if (ghostSteamHexes.length > 0) {
                    const steamKeys = ghostSteamHexes.map(hex => `queue:steam:${serverId}:${hex}`)
                    const userIds = await redis.mget(...steamKeys)
                    const pipeline = redis.pipeline()
                    for (let i = 0; i < ghostSteamHexes.length; i++) {
                        const userId = userIds[i]
                        if (userId) {
                            pipeline.del(`queue:entry:${serverId}:${userId}`)
                            pipeline.del(steamKeys[i])
                            pipeline.zrem(`queue:zset:${serverId}`, userId)
                        }
                    }
                    await pipeline.exec()
                }

                // Process queue since slots opened up
                try {
                    const { processQueue } = await import("./lib/queue.ts")
                    await processQueue(serverId)
                } catch (e) {
                    console.warn(`[fivem-bridge] processQueue unavailable for ${serverId}:`, e.message || e)
                }

                const currentStatus = shouldGoOnline ? "online" : server.status
                await publishEnrichedEvent(serverId, "server:status", { status: currentStatus })
                await publishEnrichedEvent(serverId, "queue:update")
            }
        } catch (err) {
            console.error(`[fivem-bridge] Heartbeat error for ${serverId}:`, err.message || err)
        }
    })

    // ── fivem:player-event ───────────────────────────────────────
    socket.on("fivem:player-event", async (data) => {
        try {
            const steamHex = typeof data?.steamHex === "string" ? data.steamHex.trim().toLowerCase() : ""
            const event = typeof data?.event === "string" ? data.event.trim() : ""

            if (!steamHex || !event || !/^[0-9a-f]{1,20}$/i.test(steamHex)) return

            const prisma = await getSharedPrisma()
            const redis = await getSharedRedis()

            if (event === "connected") {
                await prisma.playerSession.create({
                    data: { steamHex, serverId },
                })

                // Update queue entry: accepted → connected
                const steamKey = `queue:steam:${serverId}:${steamHex}`
                const userId = await redis.get(steamKey)
                if (userId) {
                    const entryKey = `queue:entry:${serverId}:${userId}`
                    const raw = await redis.get(entryKey)
                    if (raw) {
                        const entry = JSON.parse(raw)
                        if (entry.status === "accepted") {
                            entry.status = "connected"
                            entry.connectedAt = new Date().toISOString()
                            const pipeline = redis.pipeline()
                            pipeline.set(entryKey, JSON.stringify(entry), "EX", 24 * 60 * 60)
                            pipeline.zrem(`queue:zset:${serverId}`, userId)
                            pipeline.expire(steamKey, 24 * 60 * 60)
                            await pipeline.exec()
                        }
                    }
                }

                await publishEnrichedEvent(serverId, "server:status")
            }

            if (event === "disconnected") {
                await prisma.playerSession.updateMany({
                    where: { steamHex, serverId, disconnectedAt: null },
                    data: { disconnectedAt: new Date() },
                })

                // Remove queue entry
                const steamKey = `queue:steam:${serverId}:${steamHex}`
                const userId = await redis.get(steamKey)
                if (userId) {
                    const pipeline = redis.pipeline()
                    pipeline.del(`queue:entry:${serverId}:${userId}`)
                    pipeline.del(steamKey)
                    pipeline.zrem(`queue:zset:${serverId}`, userId)
                    await pipeline.exec()
                }

                // Process queue so next person gets offered
                try {
                    const { processQueue } = await import("./lib/queue.ts")
                    await processQueue(serverId)
                } catch (e) {
                    console.warn(`[fivem-bridge] processQueue unavailable for ${serverId}:`, e.message || e)
                }

                await publishEnrichedEvent(serverId, "server:status")
                await publishEnrichedEvent(serverId, "queue:update")
            }
        } catch (err) {
            console.error(`[fivem-bridge] Player event error for ${serverId}:`, err.message || err)
        }
    })

    // ── fivem:status ─────────────────────────────────────────────
    socket.on("fivem:status", async (data) => {
        try {
            const event = typeof data?.event === "string" ? data.event.trim() : ""
            if (!event || !["started", "stopping"].includes(event)) return

            const prisma = await getSharedPrisma()

            const server = await prisma.server.findUnique({
                where: { id: serverId },
                select: { status: true, name: true },
            })
            if (!server) return

            if (event === "stopping") {
                const newStatus = server.status === "maintenance" ? "maintenance" : "restarting"
                await prisma.server.update({
                    where: { id: serverId },
                    data: { status: newStatus },
                })

                // Full queue + session + reconnect priority wipe
                await fullClearServerData(serverId)

                await publishEnrichedEvent(serverId, "server:status", { status: newStatus })

                console.log(`[fivem-bridge] Server "${serverName}" stopped — queue cleared, status: ${newStatus}`)
            }

            if (event === "started") {
                const startStatus = server.status === "maintenance" ? "maintenance" : "online"
                await prisma.server.update({
                    where: { id: serverId },
                    data: { status: startStatus, lastHeartbeatAt: new Date() },
                })

                // Full clean slate
                await fullClearServerData(serverId)

                await publishEnrichedEvent(serverId, "server:status", { status: startStatus })

                console.log(`[fivem-bridge] Server "${serverName}" started — queue cleared, status: ${startStatus}`)
            }
        } catch (err) {
            console.error(`[fivem-bridge] Status event error for ${serverId}:`, err.message || err)
        }
    })

    // ── fivem:check-player ───────────────────────────────────────
    socket.on("fivem:check-player", async (data, ack) => {
        try {
            if (typeof ack !== "function") return

            const steamHex = typeof data?.steamHex === "string" ? data.steamHex.trim().toLowerCase() : null
            const discordId = typeof data?.discordId === "string" ? data.discordId.trim() : null

            if (!steamHex && !discordId) {
                return ack({ allowed: false, reason: "missing_identifiers" })
            }

            if (steamHex && !/^[0-9a-f]{1,20}$/i.test(steamHex)) {
                return ack({ allowed: false, reason: "invalid_steam" })
            }

            const prisma = await getSharedPrisma()
            const redis = await getSharedRedis()

            const server = await prisma.server.findUnique({
                where: { id: serverId },
                select: { id: true, name: true, status: true, lastHeartbeatAt: true, slots: true, joinTimeoutSecs: true },
            })
            if (!server) return ack({ allowed: false, reason: "server_not_found" })

            // Block connections when server is not accepting
            if (server.status === "restarting") return ack({ allowed: false, reason: "server_restarting" })
            if (server.status === "offline") return ack({ allowed: false, reason: "server_offline" })
            if (server.status === "maintenance") return ack({ allowed: false, reason: "server_maintenance" })

            // Resolve userId from steamHex or discordId
            let userId = null

            if (steamHex) {
                userId = await redis.get(`queue:steam:${serverId}:${steamHex}`)
            }

            if (!userId && discordId) {
                const user = await prisma.user.findFirst({
                    where: { discordId },
                    select: { id: true },
                })
                if (user) userId = user.id
            }

            if (!userId) return ack({ allowed: false, reason: "not_in_queue" })

            // Check queue entry
            const entryKey = `queue:entry:${serverId}:${userId}`
            const raw = await redis.get(entryKey)
            if (!raw) return ack({ allowed: false, reason: "not_in_queue" })

            const entry = JSON.parse(raw)
            if (entry.status !== "accepted") return ack({ allowed: false, reason: "not_accepted" })

            // Check join timeout
            if (entry.acceptedAt) {
                const elapsed = Date.now() - new Date(entry.acceptedAt).getTime()
                const joinTimeoutMs = (server.joinTimeoutSecs ?? 480) * 1000
                if (elapsed > joinTimeoutMs) {
                    const pipeline = redis.pipeline()
                    pipeline.del(entryKey)
                    if (steamHex) pipeline.del(`queue:steam:${serverId}:${steamHex}`)
                    pipeline.zrem(`queue:zset:${serverId}`, userId)
                    await pipeline.exec()
                    return ack({ allowed: false, reason: "join_expired" })
                }
            }

            // Cross-validate identities
            const user = await prisma.user.findUnique({
                where: { id: userId },
                select: { discordId: true, steamHex: true },
            })
            if (!user) return ack({ allowed: false, reason: "not_in_queue" })

            if (discordId && user.discordId && user.discordId !== discordId) {
                return ack({ allowed: false, reason: "mismatch_discord" })
            }
            if (steamHex && user.steamHex && user.steamHex.toLowerCase() !== steamHex.toLowerCase()) {
                return ack({ allowed: false, reason: "mismatch_steam" })
            }

            // Check if the server has capacity
            const activeCount = await prisma.playerSession.count({
                where: { serverId, disconnectedAt: null },
            })
            if (activeCount >= server.slots) {
                return ack({ allowed: false, reason: "server_full" })
            }

            ack({ allowed: true })
        } catch (err) {
            console.error(`[fivem-bridge] Check-player error for ${serverId}:`, err.message || err)
            if (typeof ack === "function") ack({ allowed: false, reason: "internal_error" })
        }
    })

    // ── Disconnect handling ──────────────────────────────────────
    socket.on("disconnect", (reason) => {
        console.log(`[fivem-bridge] Server "${serverName}" (${serverId}) disconnected: ${reason}`)

        // Start a 3s grace timer — if no reconnect, mark server offline
        globalThis.__fivemDisconnectTimers[serverId] = setTimeout(async () => {
            delete globalThis.__fivemDisconnectTimers[serverId]

            // Check if another socket reconnected in the meantime
            const room = fivemNs.adapter.rooms.get(`fivem:${serverId}`)
            if (room && room.size > 0) return // Already reconnected

            console.log(`[fivem-bridge] Server "${serverName}" (${serverId}) did not reconnect — marking offline`)

            try {
                const prisma = await getSharedPrisma()
                const current = await prisma.server.findUnique({
                    where: { id: serverId },
                    select: { status: true },
                })
                if (!current || (current.status !== "online" && current.status !== "restarting")) return

                await prisma.server.update({
                    where: { id: serverId },
                    data: { status: "offline" },
                })

                // Full queue + session + reconnect priority wipe
                await fullClearServerData(serverId)

                // Notify via Redis pub/sub
                const redis = await getSharedRedis()
                const offlineEvent = {
                    type: "server:status",
                    serverId,
                    data: { status: "offline" },
                    payload: { playerCount: 0, queueCount: 0, status: "offline" },
                }
                const queueEvent = {
                    type: "queue:update",
                    serverId,
                    payload: { playerCount: 0, queueCount: 0, status: "offline" },
                }
                await redis.publish(PUBSUB_CHANNEL, JSON.stringify(offlineEvent))
                await redis.publish(PUBSUB_CHANNEL, JSON.stringify(queueEvent))
            } catch (err) {
                console.error(`[fivem-bridge] Disconnect cleanup error for ${serverId}:`, err.message || err)
            }
        }, FIVEM_DISCONNECT_GRACE_MS)
    })
})

// --- Start Server ---
httpServer.listen(port, "0.0.0.0", () => {
    console.log(`[fivem-bridge] FiveM Bridge listening on 0.0.0.0:${port}`)
    console.log(`[fivem-bridge] FiveM servers should connect to ws://<this-server-ip>:${port}/fivem`)
})
