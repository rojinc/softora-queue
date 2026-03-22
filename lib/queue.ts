import Redis from "ioredis"
import { prisma } from "@/lib/prisma"
import { getRedis } from "@/lib/redis"
import { publishQueueEvent } from "./queue-events"

// ── Heartbeat staleness ────────────────────────────────────────────
// If a server's lastHeartbeatAt is older than this many seconds, it is
// considered stale and will be automatically marked offline.
// ~2× the heartbeat interval (5s) = 12s, for near-instant offline detection.
const HEARTBEAT_STALE_SECONDS = 12

/**
 * Check whether a server's heartbeat is stale and, if so, mark it offline.
 * Returns the *effective* status after the check — callers should use this
 * instead of `server.status` directly.
 *
 * Only transitions "online" → "offline" (never touches maintenance).
 */
export async function resolveServerStatus(server: {
    id: string
    name: string
    status: string
    lastHeartbeatAt: Date | null
}): Promise<string> {
    // Only relevant for servers currently showing as online or restarting
    if (server.status !== "online" && server.status !== "restarting") return server.status

    // No heartbeat timestamp at all — stale by definition
    const stale =
        !server.lastHeartbeatAt ||
        Date.now() - server.lastHeartbeatAt.getTime() > HEARTBEAT_STALE_SECONDS * 1000

    if (!stale) return server.status

    // Mark offline in database
    await prisma.server.update({
        where: { id: server.id },
        data: { status: "offline" },
    })

    // Clear queue + close sessions (isRestart=true so reconnect priority is invalidated)
    await clearServerQueue(server.id, true)

    console.log(
        `[heartbeat] Server "${server.name}" (${server.id}) heartbeat stale — auto-marked offline`
    )

    return "offline"
}

// Fallback defaults (used when server config is unavailable)
export const DEFAULT_OFFER_TIMEOUT_SECS = 60
export const DEFAULT_JOIN_TIMEOUT_SECS = 480
export const DEFAULT_REJOIN_WINDOW_SECS = 300

// Legacy exports for backwards compatibility — prefer getServerTimingConfig()
export const OFFER_TIMEOUT_MS = DEFAULT_OFFER_TIMEOUT_SECS * 1000
export const JOIN_TIMEOUT_MS = DEFAULT_JOIN_TIMEOUT_SECS * 1000
export const REJOIN_WINDOW_MS = DEFAULT_REJOIN_WINDOW_SECS * 1000

// TTL for queue entry keys (4 hours) — safety net against orphaned keys.
// Must be longer than the maximum joinTimeoutSecs (3600s) to prevent
// accepted entries from expiring before the join window closes.
export const ENTRY_TTL_SECONDS = 12 * 60 * 60

// Connected entry TTL (24 hours) — longer because reserved-slot tracking
// needs tier info from connected entries. Cleaned up on player disconnect.
export const CONNECTED_ENTRY_TTL_SECONDS = 24 * 60 * 60

// Safe priority bounds — ensures scores stay within Number.MAX_SAFE_INTEGER
export const MIN_PRIORITY = 0
export const MAX_PRIORITY = 999

export interface ServerTimingConfig {
    offerTimeoutMs: number
    joinTimeoutMs: number
    rejoinWindowMs: number
}

/**
 * Fetch timing config for a server from the database.
 * Falls back to defaults if server is not found.
 */
// In-memory cache for server timing config (refreshes every 30s).
// These values change very rarely (admin edits) but are queried on every
// queue operation, so caching avoids a DB round-trip each time.
const timingCache = new Map<string, { config: ServerTimingConfig; expiresAt: number }>()
const TIMING_CACHE_TTL_MS = 30_000

export async function getServerTimingConfig(serverId: string): Promise<ServerTimingConfig> {
    const cached = timingCache.get(serverId)
    if (cached && Date.now() < cached.expiresAt) return cached.config

    const server = await prisma.server.findUnique({
        where: { id: serverId },
        select: { offerTimeoutSecs: true, joinTimeoutSecs: true, rejoinWindowSecs: true },
    })
    const config: ServerTimingConfig = {
        offerTimeoutMs: (server?.offerTimeoutSecs ?? DEFAULT_OFFER_TIMEOUT_SECS) * 1000,
        joinTimeoutMs: (server?.joinTimeoutSecs ?? DEFAULT_JOIN_TIMEOUT_SECS) * 1000,
        rejoinWindowMs: (server?.rejoinWindowSecs ?? DEFAULT_REJOIN_WINDOW_SECS) * 1000,
    }
    timingCache.set(serverId, { config, expiresAt: Date.now() + TIMING_CACHE_TTL_MS })
    return config
}

/** Invalidate the timing config cache for a server (call after admin edits). */
export function invalidateTimingCache(serverId: string) {
    timingCache.delete(serverId)
}

// --- Redis Key Generators ---
export const getQueueZsetKey = (serverId: string) => `queue:zset:${serverId}`
export const getQueueEntryKey = (serverId: string, userId: string) => `queue:entry:${serverId}:${userId}`
export const getSteamLookupKey = (serverId: string, steamHex: string) => `queue:steam:${serverId}:${steamHex}`
export const getServerRestartKey = (serverId: string) => `server:restart:${serverId}`

export type QueueEntryStatus = "waiting" | "offered" | "accepted" | "connected"

export interface RedisQueueEntry {
    id: string
    userId: string
    serverId: string
    status: QueueEntryStatus
    priority: number
    queueName: string
    joinedAt: string
    offeredAt?: string
    acceptedAt?: string
    connectedAt?: string
    steamHex?: string
}

/**
 * Score generation for Sorted Set (ZSET)
 * Lower score = closer to the front of the queue
 * Priority defaults ranging [0 - 999] combined with timestamp for sorting ties.
 *
 * Uses integer arithmetic to avoid floating-point precision loss with large numbers.
 * Priority is clamped to [0, 999] to guarantee scores stay within MAX_SAFE_INTEGER.
 * Formula: clampedPriority * 1e12 + timestamp
 * The 1e12 multiplier provides ~31 years of separation between priority levels,
 * while keeping the maximum score well within Number.MAX_SAFE_INTEGER (≈9e15).
 */
export function generateQueueScore(priority: number, joinedAt: Date): number {
    const clamped = Math.max(MIN_PRIORITY, Math.min(MAX_PRIORITY, Math.floor(priority)))
    return clamped * 1e12 + joinedAt.getTime()
}

/**
 * Collect matching Redis keys using SCAN (non-blocking, production-safe).
 * Unlike KEYS, SCAN does not block the Redis server.
 * Accepts a Redis client to avoid redundant getRedis() lookups.
 */
async function scanKeys(redis: Redis, pattern: string): Promise<string[]> {
    return new Promise((resolve, reject) => {
        const keys: string[] = []
        const stream = redis.scanStream({ match: pattern, count: 100 })
        stream.on("data", (batch: string[]) => {
            keys.push(...batch)
        })
        stream.on("end", () => resolve(keys))
        stream.on("error", reject)
    })
}

/**
 * Batch-fetch multiple Redis keys and parse as RedisQueueEntry.
 * Returns entries paired with their keys. Skips null/invalid entries.
 * Accepts a Redis client to avoid redundant getRedis() lookups.
 */
async function mgetEntries(redis: Redis, keys: string[]): Promise<{ key: string; entry: RedisQueueEntry }[]> {
    if (keys.length === 0) return []

    const values = await redis.mget(...keys)
    const result: { key: string; entry: RedisQueueEntry }[] = []
    for (let i = 0; i < keys.length; i++) {
        const raw = values[i]
        if (raw) {
            try {
                result.push({ key: keys[i], entry: JSON.parse(raw) })
            } catch {
                // Skip malformed entries
            }
        }
    }
    return result
}

/**
 * Clean up expired queue entries:
 * - Offers not accepted within the configured offer timeout
 * - Accepted entries not connected within the configured join timeout
 *
 * Uses SCAN (non-blocking) and MGET (batch read) for efficiency.
 */
export async function cleanupExpiredEntries(serverId: string, config?: ServerTimingConfig) {
    const redis = await getRedis()
    if (!redis) return

    const timing = config ?? await getServerTimingConfig(serverId)

    const entryKeys = await scanKeys(redis, `queue:entry:${serverId}:*`)
    if (entryKeys.length === 0) return

    const entries = await mgetEntries(redis, entryKeys)
    if (entries.length === 0) return

    const now = Date.now()
    const pipeline = redis.pipeline()
    let hasDeletions = false
    const zKey = getQueueZsetKey(serverId)

    for (const { key, entry } of entries) {
        let shouldDelete = false

        if (entry.status === "offered" && entry.offeredAt) {
            if (now - new Date(entry.offeredAt).getTime() > timing.offerTimeoutMs) shouldDelete = true
        }

        if (entry.status === "accepted" && entry.acceptedAt) {
            if (now - new Date(entry.acceptedAt).getTime() > timing.joinTimeoutMs) shouldDelete = true
        }

        if (shouldDelete) {
            pipeline.del(key)
            pipeline.zrem(zKey, entry.userId)
            if (entry.steamHex) pipeline.del(getSteamLookupKey(serverId, entry.steamHex))
            hasDeletions = true
        }
    }

    if (hasDeletions) {
        await pipeline.exec()
        await publishEnrichedQueueEvent({ type: "queue:update", serverId })
    }
}

/**
 * Check if a user recently disconnected and deserves rejoin priority.
 * This checks the historical MySQL tables.
 *
 * Sessions closed before the last server restart are excluded — a server
 * restart clears reconnect priority so all players start fresh.
 */
export async function getRejoinPriority(steamHex: string, serverId: string, config?: ServerTimingConfig): Promise<number | null> {
    const timing = config ?? await getServerTimingConfig(serverId)
    const cutoff = new Date(Date.now() - timing.rejoinWindowMs)

    // If server restarted after the cutoff, use the restart timestamp instead
    // so that pre-restart disconnects don't grant reconnect priority.
    const redis = await getRedis()
    let effectiveCutoff = cutoff
    if (redis) {
        const restartTs = await redis.get(getServerRestartKey(serverId))
        if (restartTs) {
            const restartDate = new Date(parseInt(restartTs, 10))
            if (restartDate > effectiveCutoff) {
                effectiveCutoff = restartDate
            }
        }
    }

    const recentSession = await prisma.playerSession.findFirst({
        where: {
            steamHex,
            serverId,
            disconnectedAt: { gte: effectiveCutoff },
        },
        orderBy: { disconnectedAt: "desc" },
    })

    // Return priority 0 (highest) for rejoin players
    return recentSession ? 0 : null
}

/**
 * Get the number of active players on a server (connected queue entries).
 */
export async function getActivePlayerCount(serverId: string): Promise<number> {
    return prisma.playerSession.count({
        where: {
            serverId,
            disconnectedAt: null,
        },
    })
}

/**
 * Publish a queue event enriched with current server counts (playerCount, queueCount, status).
 * Fetches counts from Redis/DB so clients can update state directly from the WS event
 * without making a follow-up GET request.
 */
export async function publishEnrichedQueueEvent(
    event: Parameters<typeof publishQueueEvent>[0]
): Promise<void> {
    try {
        const redis = await getRedis()
        const zKey = getQueueZsetKey(event.serverId)
        const [playerCount, queueCount] = await Promise.all([
            getActivePlayerCount(event.serverId),
            redis ? redis.zcard(zKey) : Promise.resolve(0),
        ])
        const status = event.data?.status as string | undefined
        await publishQueueEvent({
            ...event,
            payload: { playerCount, queueCount, ...(status ? { status } : {}) },
        })
    } catch {
        // Fall back to un-enriched publish
        await publishQueueEvent(event)
    }
}

/**
 * Get the number of pending slots (offered + accepted entries that haven't expired).
 * These represent players who have been offered a slot or accepted but not yet connected.
 * Uses SCAN and MGET for efficient batch reads.
 */
export async function getPendingSlotCount(serverId: string, config?: ServerTimingConfig): Promise<number> {
    const redis = await getRedis()
    if (!redis) return 0

    const timing = config ?? await getServerTimingConfig(serverId)

    const entryKeys = await scanKeys(redis, `queue:entry:${serverId}:*`)
    if (entryKeys.length === 0) return 0

    const entries = await mgetEntries(redis, entryKeys)
    const now = Date.now()
    let reservedCount = 0

    for (const { entry } of entries) {
        if (entry.status === "offered" && entry.offeredAt) {
            if (now - new Date(entry.offeredAt).getTime() <= timing.offerTimeoutMs) reservedCount++
        }

        if (entry.status === "accepted" && entry.acceptedAt) {
            if (now - new Date(entry.acceptedAt).getTime() <= timing.joinTimeoutMs) reservedCount++
        }
    }

    return reservedCount
}

/**
 * Get available slot count on a server.
 * Runs active player count and reserved slot count in parallel for speed.
 */
export async function getAvailableSlots(serverId: string, config?: ServerTimingConfig): Promise<number> {
    const server = await prisma.server.findUnique({
        where: { id: serverId },
        select: { slots: true },
    })
    if (!server) return 0

    const [activePlayers, pendingSlots] = await Promise.all([
        getActivePlayerCount(serverId),
        getPendingSlotCount(serverId, config),
    ])

    return Math.max(0, server.slots - activePlayers - pendingSlots)
}

// Distributed lock key prefix — prevents concurrent processQueue executions per server
const PROCESS_LOCK_PREFIX = "queue:lock:"
const PROCESS_LOCK_TTL_MS = 5000 // auto-expire lock after 5s as a safety net

/**
 * Count per-tier occupancy: how many players from each queue tier are
 * currently offered, accepted, or connected on the server.
 * Used by reserved-slot logic to determine tier availability.
 */
async function getTierOccupancy(serverId: string): Promise<Map<string, number>> {
    const redis = await getRedis()
    const occupancy = new Map<string, number>()
    if (!redis) return occupancy

    const entryKeys = await scanKeys(redis, `queue:entry:${serverId}:*`)
    if (entryKeys.length === 0) return occupancy

    const entries = await mgetEntries(redis, entryKeys)
    for (const { entry } of entries) {
        if (entry.status === "offered" || entry.status === "accepted" || entry.status === "connected") {
            occupancy.set(entry.queueName, (occupancy.get(entry.queueName) ?? 0) + 1)
        }
    }

    return occupancy
}

/**
 * Simple slot offering for servers without reserved slots (fast path).
 * Uses ZPOPMIN to atomically remove and offer the next N users.
 * Validates pipeline results so only users whose SET succeeded are returned.
 * @returns List of user IDs that were successfully offered slots.
 */
async function offerSlotsSimple(redis: Redis, serverId: string, count: number): Promise<string[]> {
    const zKey = getQueueZsetKey(serverId)
    const popped = await redis.zpopmin(zKey, count)
    if (popped.length === 0) return []

    const candidates: { userId: string; score: number }[] = []
    for (let i = 0; i < popped.length; i += 2) {
        candidates.push({ userId: popped[i], score: parseFloat(popped[i + 1]) })
    }

    const entryKeys = candidates.map(c => getQueueEntryKey(serverId, c.userId))
    const values = await redis.mget(...entryKeys)

    const nowStr = new Date().toISOString()
    const pipeline = redis.pipeline()
    // Track which pipeline command index corresponds to each candidate's SET
    const setResultIndexes: { candidateIdx: number; cmdIdx: number }[] = []
    let cmdIdx = 0

    for (let i = 0; i < candidates.length; i++) {
        const raw = values[i]
        if (!raw) {
            pipeline.zadd(zKey, candidates[i].score, candidates[i].userId)
            cmdIdx++
            continue
        }
        try {
            const entry: RedisQueueEntry = JSON.parse(raw)
            entry.status = "offered"
            entry.offeredAt = nowStr
            pipeline.set(entryKeys[i], JSON.stringify(entry), "EX", ENTRY_TTL_SECONDS)
            setResultIndexes.push({ candidateIdx: i, cmdIdx })
            cmdIdx++
            // Refresh steam lookup TTL to match entry TTL
            if (entry.steamHex) {
                pipeline.expire(getSteamLookupKey(serverId, entry.steamHex), ENTRY_TTL_SECONDS)
                cmdIdx++
            }
        } catch {
            pipeline.zadd(zKey, candidates[i].score, candidates[i].userId)
            cmdIdx++
        }
    }

    const results = await pipeline.exec()
    if (!results) return []

    // Only return user IDs for which the SET command succeeded
    const offeredUserIds: string[] = []
    for (const { candidateIdx, cmdIdx: idx } of setResultIndexes) {
        if (idx < results.length && !results[idx][0]) {
            // results[idx][0] is the error (null means success)
            offeredUserIds.push(candidates[candidateIdx].userId)
        }
    }

    return offeredUserIds
}

/**
 * Process the queue: offer slots to the next users in the Redis ZSET line.
 * Enforces per-tier reserved slots so that reserved capacity is exclusively
 * available to users of that tier. If a tier's reserved slots are full, users
 * from that tier compete for general (unreserved) slots like everyone else.
 *
 * Protected by a per-server distributed lock to prevent race conditions.
 */
export async function processQueue(serverId: string) {
    const redis = await getRedis()
    if (!redis) return

    // ── Acquire per-server distributed lock ──
    const lockKey = `${PROCESS_LOCK_PREFIX}${serverId}`
    const lockValue = crypto.randomUUID()
    const acquired = await redis.set(lockKey, lockValue, "PX", PROCESS_LOCK_TTL_MS, "NX")
    if (!acquired) return

    // Collect offered user IDs inside the lock; publish notifications outside
    let offeredUserIds: string[] = []

    try {
        const config = await getServerTimingConfig(serverId)
        await cleanupExpiredEntries(serverId, config)

        // Fetch server capacity, status, and tier reservation config
        const server = await prisma.server.findUnique({
            where: { id: serverId },
            select: {
                slots: true,
                status: true,
                queues: { select: { name: true, priority: true, reservedSlots: true } },
            },
        })
        if (!server) return

        // Skip processing when server is offline or restarting
        if (server.status === "offline" || server.status === "restarting") return

        // Count total occupied = connected players + pending (offered/accepted)
        const [activePlayers, pendingCount] = await Promise.all([
            getActivePlayerCount(serverId),
            getPendingSlotCount(serverId, config),
        ])
        const totalOccupied = activePlayers + pendingCount
        if (totalOccupied >= server.slots) return

        // ── Build tier reservation map: queueName → reservedSlots ──
        const tierReservedMap = new Map<string, number>()
        for (const q of server.queues) {
            if (q.reservedSlots > 0) {
                tierReservedMap.set(q.name, q.reservedSlots)
            }
        }
        const totalReservedSlots = Array.from(tierReservedMap.values()).reduce((a, b) => a + b, 0)

        // ── Fast path: no reserved slots configured → simple ZPOPMIN ──
        if (totalReservedSlots === 0) {
            offeredUserIds = await offerSlotsSimple(redis, serverId, server.slots - totalOccupied)
            return
        }

        // ── Reserved-slots path ──
        // Get per-tier occupancy (connected + offered + accepted from Redis entries)
        const tierOccupancy = await getTierOccupancy(serverId)

        // Calculate per-tier reserved availability
        const tierReservedAvailable = new Map<string, number>()
        let totalInReserved = 0

        for (const [tierName, reserved] of tierReservedMap) {
            const occupied = tierOccupancy.get(tierName) ?? 0
            const inReserved = Math.min(occupied, reserved)
            totalInReserved += inReserved
            tierReservedAvailable.set(tierName, Math.max(0, reserved - inReserved))
        }

        // General pool = total slots minus all reserved slots
        const generalPoolSize = server.slots - totalReservedSlots
        // General occupied = everyone minus those filling reserved slots
        const generalOccupied = totalOccupied - totalInReserved
        const generalAvailable = Math.max(0, generalPoolSize - generalOccupied)

        // Cap total offers at actual server capacity remaining (safety guard)
        let maxOffers = server.slots - totalOccupied

        // Check if any slots are available at all
        let anyReservedAvailable = false
        for (const v of tierReservedAvailable.values()) {
            if (v > 0) { anyReservedAvailable = true; break }
        }
        if (generalAvailable <= 0 && !anyReservedAvailable) return

        // Read the ZSET in order WITHOUT removing (we selectively offer)
        const zKey = getQueueZsetKey(serverId)
        const allMembersRaw = await redis.zrange(zKey, 0, -1, "WITHSCORES")
        if (allMembersRaw.length === 0) return

        const members: { userId: string; score: number }[] = []
        for (let i = 0; i < allMembersRaw.length; i += 2) {
            members.push({ userId: allMembersRaw[i], score: parseFloat(allMembersRaw[i + 1]) })
        }

        // Batch-read all entry keys
        const entryKeys = members.map(m => getQueueEntryKey(serverId, m.userId))
        const entryValues = await redis.mget(...entryKeys)

        const toOffer: { userId: string; entryKey: string; entry: RedisQueueEntry }[] = []

        // Mutable copies for tracking availability as we walk the queue
        const tierAvail = new Map(tierReservedAvailable)
        let genAvail = generalAvailable

        const nowStr = new Date().toISOString()

        for (let i = 0; i < members.length; i++) {
            if (maxOffers <= 0) break

            // Stop if nothing available
            let hasSlots = genAvail > 0
            if (!hasSlots) {
                for (const v of tierAvail.values()) {
                    if (v > 0) { hasSlots = true; break }
                }
            }
            if (!hasSlots) break

            const raw = entryValues[i]
            if (!raw) continue

            let entry: RedisQueueEntry
            try {
                entry = JSON.parse(raw)
            } catch {
                continue
            }

            if (entry.status !== "waiting") continue

            const tierName = entry.queueName
            const tierAvailCount = tierAvail.get(tierName) ?? 0

            if (tierAvailCount > 0) {
                // Use a reserved slot for this user's tier
                tierAvail.set(tierName, tierAvailCount - 1)
                toOffer.push({ userId: members[i].userId, entryKey: entryKeys[i], entry })
                maxOffers--
            } else if (genAvail > 0) {
                // Use a general slot
                genAvail--
                toOffer.push({ userId: members[i].userId, entryKey: entryKeys[i], entry })
                maxOffers--
            }
            // else: no slot available for this user's tier — skip but continue
            // checking later users who might be from a tier with reserved availability
        }

        if (toOffer.length === 0) return

        // Pipeline: update offered entries and remove from ZSET
        // Track SET command indexes for result validation
        const pipeline = redis.pipeline()
        const setIndexes: number[] = []
        let cmdIdx = 0
        for (const { userId, entryKey, entry } of toOffer) {
            entry.status = "offered"
            entry.offeredAt = nowStr
            pipeline.set(entryKey, JSON.stringify(entry), "EX", ENTRY_TTL_SECONDS)
            setIndexes.push(cmdIdx)
            cmdIdx++
            pipeline.zrem(zKey, userId)
            cmdIdx++
            // Refresh steam lookup TTL to match entry TTL
            if (entry.steamHex) {
                pipeline.expire(getSteamLookupKey(serverId, entry.steamHex), ENTRY_TTL_SECONDS)
                cmdIdx++
            }
        }

        const results = await pipeline.exec()
        if (!results) return

        // Only collect user IDs for which the SET command succeeded
        for (let i = 0; i < toOffer.length; i++) {
            if (setIndexes[i] < results.length && !results[setIndexes[i]][0]) {
                offeredUserIds.push(toOffer[i].userId)
            }
        }
    } finally {
        // ── Release lock only if we still own it (compare-and-delete via Lua) ──
        const luaRelease = `
            if redis.call("get", KEYS[1]) == ARGV[1] then
                return redis.call("del", KEYS[1])
            else
                return 0
            end
        `
        await redis.eval(luaRelease, 1, lockKey, lockValue).catch((err) => {
            console.error(`[queue] Failed to release lock for ${serverId}:`, err)
        })
    }

    // ── Publish notifications outside the lock to minimise lock hold time ──
    if (offeredUserIds.length > 0) {
        await Promise.all([
            ...offeredUserIds.map((userId) =>
                publishQueueEvent({ type: "queue:offer", serverId, userId }),
            ),
            publishEnrichedQueueEvent({ type: "queue:update", serverId }),
        ])
    }
}

export async function determinePriority(
    userId: string,
    serverId: string,
    discordRoles: string[]
): Promise<{ priority: number; queueName: string; joinedAt?: Date }> {
    let basePriority = 999
    let baseQueueName = "Normal"

    // Check server queue tiers matching user's Discord roles
    const serverQueues = await prisma.queue.findMany({
        where: { serverId },
        orderBy: { priority: "asc" },
    })

    for (const queue of serverQueues) {
        if (discordRoles.includes(queue.discordRoleId)) {
            basePriority = queue.priority
            baseQueueName = queue.name
            break
        }
    }

    // Check rejoin priority
    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { steamHex: true },
    })

    if (user?.steamHex) {
        const rejoinPriority = await getRejoinPriority(user.steamHex, serverId)
        if (rejoinPriority !== null) {
            // Reconnect priority = absolute front of queue (priority 0 + old timestamp)
            // This beats ALL tiers, ensuring reconnecting players get in first
            const joinedAt = new Date(Date.now() - 24 * 60 * 60 * 1000)
            return { priority: 0, queueName: "Rejoin Priority", joinedAt }
        }
    }

    return { priority: basePriority, queueName: baseQueueName }
}

/**
 * Clear all queue data for a server — removes every Redis key (queue entries,
 * sorted set, steam lookups, simulation flag) and closes open player sessions.
 *
 * Used when the FiveM server restarts/stops or when an admin sets the server
 * to offline/maintenance/restarting. After clearing, a queue:update and
 * server:status event are published so all web clients update immediately.
 *
 * If `isRestart` is true, a restart timestamp is recorded in Redis so that
 * getRejoinPriority() can exclude pre-restart sessions from reconnect priority.
 */
export async function clearServerQueue(serverId: string, isRestart: boolean = false) {
    const redis = await getRedis()
    if (redis) {
        // Collect all Redis keys related to this server using SCAN
        const keysToDelete: string[] = [
            getQueueZsetKey(serverId),
            `${PROCESS_LOCK_PREFIX}${serverId}`,
        ]

        const patterns = [
            `queue:entry:${serverId}:*`,
            `queue:steam:${serverId}:*`,
            `queue:simulation:${serverId}`,
        ]
        for (const pattern of patterns) {
            const keys = await scanKeys(redis, pattern)
            keysToDelete.push(...keys)
        }

        if (keysToDelete.length > 0) {
            const pipeline = redis.pipeline()
            for (const key of keysToDelete) {
                pipeline.del(key)
            }
            await pipeline.exec()
        }
    }

    // Remove all database queue entries for this server
    await prisma.queueEntry.deleteMany({ where: { serverId } })

    // Close any open player sessions (mark as disconnected now)
    await prisma.playerSession.updateMany({
        where: { serverId, disconnectedAt: null },
        data: { disconnectedAt: new Date() },
    })

    // Record restart timestamp AFTER closing sessions so that all sessions
    // closed above have disconnectedAt < restartTs, ensuring getRejoinPriority()
    // correctly excludes them from reconnect priority.
    if (isRestart && redis) {
        // TTL of 2 hours — well beyond the max rejoinWindowSecs (3600s,
        // validated in admin server actions updateServer()).
        await redis.set(getServerRestartKey(serverId), Date.now().toString(), "EX", 2 * 60 * 60)
    }

    // Notify all connected clients.
    // Always include the effective status in the payload so that client-side
    // handlers can apply it instantly without a follow-up poll.
    // Determine the current DB status since the caller may have just updated it.
    const currentServer = await prisma.server.findUnique({
        where: { id: serverId },
        select: { status: true },
    })
    const effectiveStatus = currentServer?.status ?? "offline"

    await publishEnrichedQueueEvent({ type: "queue:update", serverId })
    await publishEnrichedQueueEvent({ type: "server:status", serverId, data: { status: effectiveStatus } })
}
