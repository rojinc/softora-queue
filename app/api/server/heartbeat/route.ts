import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getRedis } from "@/lib/redis"
import {
    processQueue,
    getQueueEntryKey,
    getSteamLookupKey,
    getQueueZsetKey,
    getActivePlayerCount,
} from "@/lib/queue"
import { publishEnrichedQueueEvent } from "@/lib/queue"

/**
 * POST /api/server/heartbeat
 *
 * Called periodically by the FiveM resource to reconcile the player list.
 * Detects ghost sessions (players who crashed without a proper disconnect event)
 * and keeps player counts accurate.
 *
 * Body: { apiKey: string, players: string[] }
 *   - players: array of steamHex identifiers currently on the FiveM server
 */
export async function POST(request: Request) {
    let body: Record<string, unknown>
    try {
        body = await request.json()
    } catch {
        return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 })
    }

    const apiKey = typeof body.apiKey === "string" ? body.apiKey.trim() : ""
    const players = Array.isArray(body.players) ? body.players : []

    if (!apiKey) {
        return NextResponse.json({ error: "apiKey is required" }, { status: 400 })
    }

    // Validate every steamHex in the list
    const validPlayers: string[] = []
    for (const hex of players) {
        if (typeof hex === "string" && /^[0-9a-f]{1,20}$/i.test(hex.trim())) {
            validPlayers.push(hex.trim().toLowerCase())
        }
    }

    const server = await prisma.server.findUnique({ where: { apiKey } })
    if (!server) {
        return NextResponse.json({ error: "Invalid API key" }, { status: 403 })
    }

    // Update the heartbeat timestamp.
    // If the server is currently "offline" (missed heartbeats or fresh start), bring it online.
    // If the server is in "maintenance" or "restarting" mode, leave status alone —
    // heartbeats still record the timestamp so admins can see the FiveM process is running.
    const shouldGoOnline = server.status === "offline"
    await prisma.server.update({
        where: { id: server.id },
        data: {
            lastHeartbeatAt: new Date(),
            ...(shouldGoOnline ? { status: "online" } : {}),
        },
    })

    // Reset the per-server stale timer so the watchdog knows this server is alive.
    // The timer fires if no heartbeat arrives within the stale threshold.
    const resetTimer = (globalThis as Record<string, unknown>).__resetHeartbeatTimer as
        ((serverId: string, serverName: string) => void) | undefined
    resetTimer?.(server.id, server.name)

    // Immediately notify all web clients of the status transition
    if (shouldGoOnline) {
        await publishEnrichedQueueEvent({
            type: "server:status",
            serverId: server.id,
            data: { status: "online" },
        })
    }

    // Find all open sessions for this server
    const openSessions = await prisma.playerSession.findMany({
        where: {
            serverId: server.id,
            disconnectedAt: null,
        },
        select: {
            id: true,
            steamHex: true,
        },
    })

    // Build a set of currently-connected steamHex values for O(1) lookups
    const connectedSet = new Set(validPlayers)

    // Identify ghost sessions — open in DB but NOT on the FiveM server
    const ghostSessionIds: string[] = []
    const ghostSteamHexes: string[] = []

    for (const session of openSessions) {
        if (!connectedSet.has(session.steamHex.toLowerCase())) {
            ghostSessionIds.push(session.id)
            ghostSteamHexes.push(session.steamHex)
        }
    }

    let closedCount = 0

    if (ghostSessionIds.length > 0) {
        // Close ghost sessions in bulk
        await prisma.playerSession.updateMany({
            where: { id: { in: ghostSessionIds } },
            data: { disconnectedAt: new Date() },
        })
        closedCount = ghostSessionIds.length

        // Clean up Redis entries for ghost players — batch-read all steam lookups in one call
        const redis = await getRedis()
        if (redis && ghostSteamHexes.length > 0) {
            const steamKeys = ghostSteamHexes.map(hex => getSteamLookupKey(server.id, hex))
            const userIds = await redis.mget(...steamKeys)
            const pipeline = redis.pipeline()
            for (let i = 0; i < ghostSteamHexes.length; i++) {
                const userId = userIds[i]
                if (userId) {
                    pipeline.del(getQueueEntryKey(server.id, userId))
                    pipeline.del(steamKeys[i])
                    pipeline.zrem(getQueueZsetKey(server.id), userId)
                }
            }
            await pipeline.exec()
        }

        // Process queue since slots may have opened up
        await processQueue(server.id)

        // Notify web clients with status data so instant UI update works.
        // Use computed status since server.status is the pre-update value from findUnique().
        const currentStatus = shouldGoOnline ? "online" : server.status
        await publishEnrichedQueueEvent({ type: "server:status", serverId: server.id, data: { status: currentStatus } })
        await publishEnrichedQueueEvent({ type: "queue:update", serverId: server.id })
    }

    // Return current state
    const redis = await getRedis()
    const [playerCount, queueCount] = await Promise.all([
        getActivePlayerCount(server.id),
        redis ? redis.zcard(getQueueZsetKey(server.id)) : Promise.resolve(0),
    ])

    return NextResponse.json({
        success: true,
        ghostsClosed: closedCount,
        playerCount,
        queueCount,
        maxSlots: server.slots,
        serverStatus: shouldGoOnline ? "online" : server.status,
    })
}
