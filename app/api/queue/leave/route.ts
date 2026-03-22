import { NextResponse } from "next/server"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { getRedis } from "@/lib/redis"
import {
    processQueue,
    getQueueEntryKey,
    getQueueZsetKey,
    getSteamLookupKey,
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

    // Remove from Redis via pipeline
    const pipeline = redis.pipeline()
    pipeline.del(entryKey)
    pipeline.zrem(getQueueZsetKey(serverId), session.user.id)

    if (entry.steamHex) {
        pipeline.del(getSteamLookupKey(serverId, entry.steamHex))
    }

    await pipeline.exec()

    const leaveServer = await prisma.server.findUnique({ where: { id: serverId }, select: { name: true } })
    await createAuditLog({
        actorId: session.user.id,
        action: "queue.leave",
        description: `Left queue on ${leaveServer?.name ?? serverId} (was ${entry.status})`,
        targetId: serverId,
        targetType: "server",
        metadata: { previousStatus: entry.status, queueName: entry.queueName, priority: entry.priority, serverName: leaveServer?.name },
    })

    // Process queue so next person can get the spot
    await processQueue(serverId)

    // Notify all clients about the queue change
    await publishEnrichedQueueEvent({ type: "queue:update", serverId })

    return NextResponse.json({ success: true })
}
