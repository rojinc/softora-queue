import { NextResponse } from "next/server"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { getRedis } from "@/lib/redis"
import {
    ENTRY_TTL_SECONDS,
    getQueueEntryKey,
    getQueueZsetKey,
    getSteamLookupKey,
    getServerTimingConfig,
    processQueue,
    RedisQueueEntry
} from "@/lib/queue"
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
            action: "queue.accept_blocked",
            description: `Banned user attempted to accept queue offer on ${blockedServer?.name ?? serverId}`,
            targetId: serverId,
            targetType: "server",
            metadata: { banId: activeBan.id, serverName: blockedServer?.name },
        })
        return NextResponse.json(
            { error: "You are currently banned and cannot accept queue offers." },
            { status: 403 }
        )
    }

    const redis = await getRedis()
    if (!redis) {
        return NextResponse.json({ error: "Redis not available" }, { status: 500 })
    }

    const entryKey = getQueueEntryKey(serverId, session.user.id)
    const existingRaw = await redis.get(entryKey)
    if (!existingRaw) {
        return NextResponse.json({ error: "Not in queue" }, { status: 404 })
    }

    const entry: RedisQueueEntry = JSON.parse(existingRaw)

    if (entry.status !== "offered") {
        return NextResponse.json(
            { error: "No slot offer pending" },
            { status: 400 }
        )
    }

    // Check if offer has expired using per-server config
    const config = await getServerTimingConfig(serverId)
    if (entry.offeredAt) {
        const elapsed = Date.now() - new Date(entry.offeredAt).getTime()
        if (elapsed > config.offerTimeoutMs) {
            const pipeline = redis.pipeline()
            pipeline.del(entryKey)
            pipeline.zrem(getQueueZsetKey(serverId), session.user.id)
            if (entry.steamHex) pipeline.del(getSteamLookupKey(serverId, entry.steamHex))
            await pipeline.exec()

            // Trigger queue processing so next user gets offered
            await processQueue(serverId)
            await publishEnrichedQueueEvent({ type: "queue:update", serverId })

            return NextResponse.json({ error: "Offer expired" }, { status: 410 })
        }
    }

    entry.status = "accepted"
    entry.acceptedAt = new Date().toISOString()

    // Update entry and refresh steam lookup TTL in a single pipeline
    const acceptPipeline = redis.pipeline()
    acceptPipeline.set(entryKey, JSON.stringify(entry), "EX", ENTRY_TTL_SECONDS)
    if (entry.steamHex) {
        acceptPipeline.expire(getSteamLookupKey(serverId, entry.steamHex), ENTRY_TTL_SECONDS)
    }
    await acceptPipeline.exec()

    const acceptServer = await prisma.server.findUnique({ where: { id: serverId }, select: { name: true } })
    await createAuditLog({
        actorId: session.user.id,
        action: "queue.accept",
        description: `Accepted queue offer on ${acceptServer?.name ?? serverId}`,
        targetId: serverId,
        targetType: "server",
        metadata: { acceptedAt: entry.acceptedAt, serverName: acceptServer?.name },
    })

    // Process queue so next person can get offered while this user connects
    await processQueue(serverId)

    // Notify all clients about the queue change
    await publishEnrichedQueueEvent({ type: "queue:update", serverId })

    return NextResponse.json({ entry })
}
