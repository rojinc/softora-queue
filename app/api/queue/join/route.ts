import { NextResponse } from "next/server"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { fetchDiscordRoles } from "@/lib/discord"
import { getRedis } from "@/lib/redis"
import {
    determinePriority,
    processQueue,
    getQueueEntryKey,
    getQueueZsetKey,
    getSteamLookupKey,
    generateQueueScore,
    ENTRY_TTL_SECONDS,
    RedisQueueEntry
} from "@/lib/queue"
import { publishQueueEvent } from "@/lib/queue-events"
import { publishEnrichedQueueEvent } from "@/lib/queue"
import { createAuditLog } from "@/lib/audit"

export async function POST(request: Request) {
    const session = await auth()
    if (!session?.user?.id) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    let body: Record<string, unknown>
    try {
        body = await request.json()
    } catch {
        return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 })
    }

    const serverId = typeof body.serverId === "string" ? body.serverId.trim() : ""

    if (!serverId) {
        return NextResponse.json({ error: "serverId is required" }, { status: 400 })
    }

    // Check if user is banned
    const activeBan = await prisma.ban.findFirst({
        where: {
            userId: session.user.id,
            active: true,
            OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
        },
    })
    if (activeBan) {
        const blockedServer = await prisma.server.findUnique({ where: { id: serverId }, select: { name: true } })
        await createAuditLog({
            actorId: session.user.id,
            action: "queue.join_blocked",
            description: `Banned user attempted to join queue on ${blockedServer?.name ?? serverId}`,
            targetId: serverId,
            targetType: "server",
            metadata: { banId: activeBan.id, reason: activeBan.reason, serverName: blockedServer?.name },
        })
        return NextResponse.json(
            { error: "You are currently banned and cannot join queues." },
            { status: 403 }
        )
    }

    // Check server exists
    const server = await prisma.server.findUnique({ where: { id: serverId } })
    if (!server) {
        return NextResponse.json({ error: "Server not found" }, { status: 404 })
    }

    // Check if user already has a queue entry for this server
    const redis = await getRedis()
    if (!redis) {
        return NextResponse.json({ error: "Redis not available" }, { status: 500 })
    }

    const entryKey = getQueueEntryKey(serverId, session.user.id)
    const existingRaw = await redis.get(entryKey)
    if (existingRaw) {
        return NextResponse.json({ error: "Already in queue", entry: JSON.parse(existingRaw) }, { status: 409 })
    }

    // Get user's Discord roles and SteamHex
    const user = await prisma.user.findUnique({
        where: { id: session.user.id },
        select: { discordId: true, steamHex: true },
    })

    let discordRoles: string[] = []
    if (user?.discordId) {
        discordRoles = await fetchDiscordRoles(user.discordId)
    }

    // Check allowlist if enabled
    if (server.allowlistEnabled) {
        if (!server.allowlistRoleId) {
            return NextResponse.json(
                { error: "Server allowlist is enabled but not configured. Please contact an administrator." },
                { status: 403 }
            )
        }
        if (!discordRoles.includes(server.allowlistRoleId)) {
            return NextResponse.json(
                { error: "You are not allowlisted on this server. You need the required Discord role to join." },
                { status: 403 }
            )
        }
    }

    // Check server status
    if (server.status === "offline") {
        return NextResponse.json(
            { error: "This server is currently offline." },
            { status: 403 }
        )
    }
    if (server.status === "restarting") {
        return NextResponse.json(
            { error: "This server is currently restarting. Please wait until it is back online." },
            { status: 403 }
        )
    }
    if (server.status === "maintenance") {
        if (!server.devRoleId || !discordRoles.includes(server.devRoleId)) {
            return NextResponse.json(
                { error: "This server is in maintenance mode. Only developers can join." },
                { status: 403 }
            )
        }
    }

    const priorityInfo = await determinePriority(session.user.id, serverId, discordRoles)
    const priority = priorityInfo.priority
    const queueName = priorityInfo.queueName
    const joinedAtStr = (priorityInfo.joinedAt || new Date()).toISOString()

    const newEntry: RedisQueueEntry = {
        id: crypto.randomUUID(),
        userId: session.user.id,
        serverId,
        status: "waiting",
        priority,
        queueName,
        joinedAt: joinedAtStr,
        steamHex: user?.steamHex || undefined
    }

    // Save to Redis with TTL as safety net
    const pipeline = redis.pipeline()
    pipeline.set(entryKey, JSON.stringify(newEntry), "EX", ENTRY_TTL_SECONDS)

    // Add to sorted set for prioritizing
    const score = generateQueueScore(priority, new Date(joinedAtStr))
    pipeline.zadd(getQueueZsetKey(serverId), score, session.user.id)

    if (user?.steamHex) {
        pipeline.set(getSteamLookupKey(serverId, user.steamHex), session.user.id, "EX", ENTRY_TTL_SECONDS)
    }

    await pipeline.exec()

    // Process queue to potentially offer a slot immediately
    await processQueue(serverId)

    // Refetch the entry since processQueue may have changed its status
    const updatedRaw = await redis.get(entryKey)
    const updated: RedisQueueEntry | null = updatedRaw ? JSON.parse(updatedRaw) : null

    await createAuditLog({
        actorId: session.user.id,
        action: "queue.join",
        description: `Joined queue "${queueName}" for server ${server.name} (priority ${priority})`,
        targetId: serverId,
        targetType: "server",
        metadata: { queueName, priority, entryId: newEntry.id, status: updated?.status ?? "waiting" },
    })

    // Notify all clients about the queue change
    await publishEnrichedQueueEvent({ type: "queue:update", serverId })
    if (updated?.status === "offered") {
        await publishQueueEvent({ type: "queue:offer", serverId, userId: session.user.id })
    }

    return NextResponse.json({ entry: updated })
}
