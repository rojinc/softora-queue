"use server"

import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { getRedis } from "@/lib/redis"
import { getQueueZsetKey, getQueueEntryKey, RedisQueueEntry, resolveServerStatus, publishEnrichedQueueEvent } from "@/lib/queue"
import { createAuditLog } from "@/lib/audit"

async function requireAdmin() {
    const session = await auth()
    if (!session?.user?.id || !session.user.isAdmin) {
        throw new Error("Unauthorized")
    }
    return session
}

export type QueueUser = {
    entry: RedisQueueEntry
    position: number
    user: {
        id: string
        name: string | null
        discordId: string | null
        steamHex: string | null
        image: string | null
    }
}

export async function getQueueList(
    serverId: string,
    page = 1,
    pageSize = 10,
    search = ""
): Promise<{ data: QueueUser[]; total: number }> {
    await requireAdmin()

    const redis = await getRedis()
    if (!redis) throw new Error("Redis not available")

    const zKey = getQueueZsetKey(serverId)

    // Get all users in queue ordered by score (lowest score first = index 0)
    const allUserIds = await redis.zrange(zKey, 0, -1)
    if (allUserIds.length === 0) return { data: [], total: 0 }

    // --- Prune stale entries whose Redis entry keys have expired ---
    const allEntryKeys = allUserIds.map((id) => getQueueEntryKey(serverId, id))
    const allRawEntries = await redis.mget(...allEntryKeys)

    const staleUserIds: string[] = []
    const liveUserIds: string[] = []
    const liveEntryMap = new Map<string, string>() // userId -> raw JSON

    for (let i = 0; i < allUserIds.length; i++) {
        if (allRawEntries[i]) {
            liveUserIds.push(allUserIds[i])
            liveEntryMap.set(allUserIds[i], allRawEntries[i]!)
        } else {
            staleUserIds.push(allUserIds[i])
        }
    }

    // Remove stale members from the ZSET in the background
    if (staleUserIds.length > 0) {
        redis.zrem(zKey, ...staleUserIds).catch(() => { })
    }

    if (liveUserIds.length === 0) return { data: [], total: 0 }

    let filteredUserIds = liveUserIds

    // Apply Search
    if (search.trim()) {
        const searchTerm = search.trim()
        const matchingUsers = await prisma.user.findMany({
            where: {
                id: { in: liveUserIds },
                OR: [
                    { name: { contains: searchTerm } },
                    { steamHex: { contains: searchTerm } },
                    { discordId: { contains: searchTerm } },
                ],
            },
            select: { id: true },
        })
        const matchingIds = new Set(matchingUsers.map((u) => u.id))
        filteredUserIds = liveUserIds.filter((id) => matchingIds.has(id))
    }

    const total = filteredUserIds.length

    // Paginate
    const paginatedUserIds = filteredUserIds.slice((page - 1) * pageSize, page * pageSize)

    if (paginatedUserIds.length === 0) return { data: [], total }

    // Build entries from the pre-fetched data
    const entries: (RedisQueueEntry & { originalIndex: number })[] = []
    for (let i = 0; i < paginatedUserIds.length; i++) {
        const raw = liveEntryMap.get(paginatedUserIds[i])
        if (raw) {
            try {
                const realPosition = liveUserIds.indexOf(paginatedUserIds[i])
                entries.push({ ...JSON.parse(raw), originalIndex: realPosition })
            } catch {
                // ignore invalid JSON
            }
        }
    }

    if (entries.length === 0) return { data: [], total: 0 }

    // Fetch user details from database
    const users = await prisma.user.findMany({
        where: { id: { in: entries.map((e) => e.userId) } },
        select: { id: true, name: true, discordId: true, steamHex: true, image: true },
    })

    const userMap = new Map(users.map((u) => [u.id, u]))

    // Map the results back keeping the requested sort order
    const data = entries.map((entry) => ({
        entry,
        position: entry.originalIndex + 1,
        user: userMap.get(entry.userId) || {
            id: entry.userId,
            name: "Unknown",
            discordId: null,
            steamHex: null,
            image: null,
        },
    }))

    return { data, total }
}

export async function getQueueStatusSummary(serverId: string): Promise<{
    offered: QueueUser[]
    accepted: QueueUser[]
}> {
    await requireAdmin()

    const redis = await getRedis()
    if (!redis) throw new Error("Redis not available")

    // Scan all entry keys for this server to find offered/accepted entries
    const entryKeys: string[] = []
    let cursor = "0"
    do {
        const [nextCursor, batch] = await redis.scan(cursor, "MATCH", `queue:entry:${serverId}:*`, "COUNT", 200)
        cursor = nextCursor
        entryKeys.push(...batch)
    } while (cursor !== "0")

    if (entryKeys.length === 0) return { offered: [], accepted: [] }

    const rawValues = await redis.mget(...entryKeys)

    const offeredEntries: RedisQueueEntry[] = []
    const acceptedEntries: RedisQueueEntry[] = []

    for (let i = 0; i < rawValues.length; i++) {
        const raw = rawValues[i]
        if (!raw) continue
        try {
            const entry: RedisQueueEntry = JSON.parse(raw)
            if (entry.status === "offered") offeredEntries.push(entry)
            else if (entry.status === "accepted") acceptedEntries.push(entry)
        } catch {
            // skip malformed
        }
    }

    // Collect all unique user IDs for DB lookup
    const allUserIds = [...offeredEntries, ...acceptedEntries].map((e) => e.userId)
    const users = allUserIds.length > 0
        ? await prisma.user.findMany({
            where: { id: { in: allUserIds } },
            select: { id: true, name: true, discordId: true, steamHex: true, image: true },
        })
        : []

    const userMap = new Map(users.map((u) => [u.id, u]))

    const fallbackUser = (userId: string) => ({
        id: userId, name: "Unknown", discordId: null, steamHex: null, image: null,
    })

    const mapEntries = (entries: RedisQueueEntry[]): QueueUser[] =>
        entries.map((entry) => ({
            entry,
            position: 0,
            user: userMap.get(entry.userId) || fallbackUser(entry.userId),
        }))

    return {
        offered: mapEntries(offeredEntries),
        accepted: mapEntries(acceptedEntries),
    }
}

export async function moveQueuePosition(serverId: string, userId: string, direction: "up" | "down") {
    const session = await requireAdmin()

    const redis = await getRedis()
    if (!redis) throw new Error("Redis not available")

    const zKey = getQueueZsetKey(serverId)

    // Current rank of user
    const currentRank = await redis.zrank(zKey, userId)
    if (currentRank === null) {
        throw new Error("User is not in the queue")
    }

    const targetRank = direction === "up" ? currentRank - 1 : currentRank + 1
    if (targetRank < 0) {
        throw new Error("User is already at the top of the queue")
    }

    const targetUserIdArray = await redis.zrange(zKey, targetRank, targetRank)
    if (targetUserIdArray.length === 0) {
        throw new Error("Target position is invalid or out of bounds")
    }

    const targetUserId = targetUserIdArray[0]

    const score1 = await redis.zscore(zKey, userId)
    const score2 = await redis.zscore(zKey, targetUserId)

    if (!score1 || !score2) {
        throw new Error("Could not find scores for players")
    }

    // Swap their scores in Redis ZSET to reverse their order
    const pipeline = redis.pipeline()
    pipeline.zadd(zKey, score2, userId)
    pipeline.zadd(zKey, score1, targetUserId)
    await pipeline.exec()

    const [movedUser, server] = await Promise.all([
        prisma.user.findUnique({ where: { id: userId }, select: { name: true } }),
        prisma.server.findUnique({ where: { id: serverId }, select: { name: true } }),
    ])

    await createAuditLog({
        actorId: session.user.id,
        action: "queue.move_position",
        description: `Moved ${movedUser?.name ?? "Unknown"} ${direction} from position #${currentRank + 1} to #${targetRank + 1} on ${server?.name ?? serverId}`,
        targetId: userId,
        targetType: "user",
        metadata: { serverId, serverName: server?.name, userId, userName: movedUser?.name, direction, fromPosition: currentRank + 1, toPosition: targetRank + 1, swappedWith: targetUserId },
    })

    await publishEnrichedQueueEvent({ type: "queue:update", serverId })

    return { success: true }
}

export async function moveToExactPosition(serverId: string, userId: string, newPosition: number) {
    const session = await requireAdmin()

    const redis = await getRedis()
    if (!redis) throw new Error("Redis not available")

    const zKey = getQueueZsetKey(serverId)

    const currentRank = await redis.zrank(zKey, userId)
    if (currentRank === null) {
        throw new Error("User is not in the queue")
    }

    const allMembersWithScores = await redis.zrange(zKey, 0, -1, "WITHSCORES")
    const members: { id: string; score: number }[] = []
    for (let i = 0; i < allMembersWithScores.length; i += 2) {
        members.push({
            id: allMembersWithScores[i],
            score: parseFloat(allMembersWithScores[i + 1]),
        })
    }

    if (members.length === 0) throw new Error("Queue is empty")

    const targetIdx = Math.max(0, Math.min(members.length - 1, newPosition - 1))

    if (targetIdx === currentRank) {
        return { success: true }
    }

    const memberToMove = members.splice(currentRank, 1)[0]

    let newScore: number

    if (members.length === 0) {
        newScore = memberToMove.score
    } else if (targetIdx === 0) {
        newScore = members[0].score - 1000
    } else if (targetIdx >= members.length) {
        newScore = members[members.length - 1].score + 1000
    } else {
        const scoreBefore = members[targetIdx - 1].score
        const scoreAfter = members[targetIdx].score
        newScore = (scoreBefore + scoreAfter) / 2
    }

    await redis.zadd(zKey, newScore, userId)

    const [movedUser, server] = await Promise.all([
        prisma.user.findUnique({ where: { id: userId }, select: { name: true } }),
        prisma.server.findUnique({ where: { id: serverId }, select: { name: true } }),
    ])

    await createAuditLog({
        actorId: session.user.id,
        action: "queue.move_exact",
        description: `Moved ${movedUser?.name ?? "Unknown"} from position #${currentRank + 1} to #${newPosition} on ${server?.name ?? serverId}`,
        targetId: userId,
        targetType: "user",
        metadata: { serverId, serverName: server?.name, userId, userName: movedUser?.name, fromPosition: currentRank + 1, toPosition: newPosition },
    })

    await publishEnrichedQueueEvent({ type: "queue:update", serverId })

    return { success: true }
}

export async function injectTestUsers(serverId: string, count: number) {
    const session = await requireAdmin()

    const redis = await getRedis()
    if (!redis) throw new Error("Redis not available")

    // Create fake users in DB so they have names
    const fakeUsersData = Array.from({ length: count }).map(() => ({
        name: `Test Player ${Math.floor(Math.random() * 10000)}`,
        discordId: `123456789${Math.floor(Math.random() * 1000000)}`,
        steamHex: `1100001dead${Math.floor(Math.random() * 8999 + 1000)}`
    }))

    await prisma.user.createMany({
        data: fakeUsersData,
    })

    // Fetch the newly created users to get their exact IDs
    const createdUsers = await prisma.user.findMany({
        where: { steamHex: { in: fakeUsersData.map(u => u.steamHex) } },
        take: count,
        orderBy: { createdAt: 'desc' }
    })

    const pipeline = redis.pipeline()
    const now = Date.now()

    for (let i = 0; i < createdUsers.length; i++) {
        const user = createdUsers[i]
        const priority = Math.floor(Math.random() * 3) // Random priority tier 0-2 for variety
        const joinedAtMs = now - Math.floor(Math.random() * 1000 * 60 * 30) // Random join time within last 30 mins
        const joinedAtStr = new Date(joinedAtMs).toISOString()

        const score = (Math.max(0, Math.min(999, priority))) * 1e12 + joinedAtMs
        const entryKey = getQueueEntryKey(serverId, user.id)

        const newEntry: RedisQueueEntry = {
            id: crypto.randomUUID(),
            userId: user.id,
            serverId,
            status: "waiting",
            priority,
            queueName: `Test Tier ${priority}`,
            joinedAt: joinedAtStr,
            steamHex: user.steamHex || undefined
        }

        pipeline.set(entryKey, JSON.stringify(newEntry), "EX", 30 * 60) // 30 mins TTL
        pipeline.zadd(getQueueZsetKey(serverId), score, user.id)
        if (user.steamHex) {
            pipeline.set(`queue:steam:${serverId}:${user.steamHex}`, user.id)
        }
    }

    await pipeline.exec()
    await publishEnrichedQueueEvent({ type: "queue:update", serverId })

    const injectServer = await prisma.server.findUnique({ where: { id: serverId }, select: { name: true } })

    await createAuditLog({
        actorId: session.user.id,
        action: "queue.inject_test",
        description: `Injected ${count} test users into queue on ${injectServer?.name ?? serverId}`,
        targetId: serverId,
        targetType: "server",
        metadata: { serverId, serverName: injectServer?.name, count },
    })

    return { success: true }
}

export async function clearQueue(serverId: string) {
    const session = await requireAdmin()

    const redis = await getRedis()
    if (!redis) throw new Error("Redis not available")

    const zKey = getQueueZsetKey(serverId)
    const userIds = await redis.zrange(zKey, 0, -1)

    if (userIds.length > 0) {
        const pipeline = redis.pipeline()
        const entryKeys = userIds.map((id) => getQueueEntryKey(serverId, id))

        // Get entries before deleting to clean up steam lookup keys
        const rawEntries = await redis.mget(...entryKeys)

        for (let i = 0; i < rawEntries.length; i++) {
            const raw = rawEntries[i]
            if (raw) {
                try {
                    const entry: RedisQueueEntry = JSON.parse(raw)
                    if (entry.steamHex) {
                        pipeline.del(`queue:steam:${serverId}:${entry.steamHex}`)
                    }
                } catch {
                    // ignore invalid JSON
                }
            }
        }

        pipeline.del(...entryKeys)
        pipeline.del(zKey)
        await pipeline.exec()
    }

    await publishEnrichedQueueEvent({ type: "queue:update", serverId })

    const clearServer = await prisma.server.findUnique({ where: { id: serverId }, select: { name: true } })

    await createAuditLog({
        actorId: session.user.id,
        action: "queue.clear",
        description: `Cleared entire queue on ${clearServer?.name ?? serverId} (${userIds.length} users removed)`,
        targetId: serverId,
        targetType: "server",
        metadata: { serverId, serverName: clearServer?.name, usersRemoved: userIds.length },
    })

    return { success: true }
}

export async function getSimulationMode(serverId: string) {
    await requireAdmin()

    const redis = await getRedis()
    if (!redis) return false

    const val = await redis.get(`queue:simulation:${serverId}`)
    return val === "true"
}

export async function setSimulationMode(serverId: string, enabled: boolean) {
    const session = await requireAdmin()

    const redis = await getRedis()
    if (!redis) throw new Error("Redis not available")

    if (enabled) {
        await redis.set(`queue:simulation:${serverId}`, "true")
    } else {
        await redis.del(`queue:simulation:${serverId}`)
    }

    const simServer = await prisma.server.findUnique({ where: { id: serverId }, select: { name: true } })

    await createAuditLog({
        actorId: session.user.id,
        action: "queue.simulation_mode",
        description: `${enabled ? "Enabled" : "Disabled"} simulation mode on ${simServer?.name ?? serverId}`,
        targetId: serverId,
        targetType: "server",
        metadata: { serverId, serverName: simServer?.name, enabled },
    })

    return { success: true }
}

export type ConnectedPlayer = {
    steamHex: string
    connectedAt: Date
    user: {
        id: string
        name: string | null
        discordId: string | null
        steamHex: string | null
        image: string | null
    } | null
}

export async function getConnectedPlayersCount(serverId: string): Promise<number> {
    await requireAdmin()

    return prisma.playerSession.count({
        where: { serverId, disconnectedAt: null },
    })
}

export async function getConnectedPlayers(
    serverId: string,
    page = 1,
    pageSize = 10,
    search = ""
): Promise<{ data: ConnectedPlayer[]; total: number }> {
    await requireAdmin()

    let steamHexFilter: { OR: Array<Record<string, unknown>> } | undefined

    if (search.trim()) {
        const searchTerm = search.trim()

        // Search users by name/discordId/steamHex and collect matching steamHexes
        const matchingUsers = await prisma.user.findMany({
            where: {
                steamHex: { not: null },
                OR: [
                    { name: { contains: searchTerm } },
                    { steamHex: { contains: searchTerm } },
                    { discordId: { contains: searchTerm } },
                ],
            },
            select: { steamHex: true },
        })

        const matchingSteamHexes = matchingUsers
            .map((u) => u.steamHex)
            .filter((hex): hex is string => hex !== null)

        const orConditions: Array<Record<string, unknown>> = []

        if (matchingSteamHexes.length > 0) {
            orConditions.push({ steamHex: { in: matchingSteamHexes } })
        }

        // Also match sessions directly by steamHex so "Unknown" players are searchable
        orConditions.push({ steamHex: { contains: searchTerm } })

        steamHexFilter = { OR: orConditions }
    }

    const where = {
        serverId,
        disconnectedAt: null as null,
        ...steamHexFilter,
    }

    const [sessions, total] = await Promise.all([
        prisma.playerSession.findMany({
            where,
            orderBy: { connectedAt: "desc" as const },
            skip: (page - 1) * pageSize,
            take: pageSize,
            select: {
                steamHex: true,
                connectedAt: true,
            },
        }),
        prisma.playerSession.count({ where }),
    ])

    // Fetch user details for connected players
    const steamHexes = sessions.map((s) => s.steamHex)
    const users = steamHexes.length > 0
        ? await prisma.user.findMany({
            where: { steamHex: { in: steamHexes } },
            select: { id: true, name: true, discordId: true, steamHex: true, image: true },
        })
        : []

    const userMap = new Map(users.map((u) => [u.steamHex, u]))

    const data: ConnectedPlayer[] = sessions.map((s) => ({
        steamHex: s.steamHex,
        connectedAt: s.connectedAt,
        user: userMap.get(s.steamHex) || null,
    }))

    return { data, total }
}

/**
 * Fetch the live server status + lastHeartbeatAt from the database.
 * Called by the admin UI to keep the status badge up-to-date.
 */
export async function getServerLiveStatus(serverId: string): Promise<{
    status: string
    lastHeartbeatAt: Date | null
}> {
    await requireAdmin()

    const server = await prisma.server.findUnique({
        where: { id: serverId },
        select: { id: true, name: true, status: true, lastHeartbeatAt: true },
    })

    if (!server) throw new Error("Server not found")

    // Check heartbeat freshness — if stale, reactively mark offline
    const effectiveStatus = await resolveServerStatus(server)

    return { status: effectiveStatus, lastHeartbeatAt: server.lastHeartbeatAt }
}
