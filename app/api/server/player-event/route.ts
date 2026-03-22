import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getRedis } from "@/lib/redis"
import {
    processQueue,
    getSteamLookupKey,
    getQueueEntryKey,
    getQueueZsetKey,
    CONNECTED_ENTRY_TTL_SECONDS,
    RedisQueueEntry
} from "@/lib/queue"
import { publishEnrichedQueueEvent } from "@/lib/queue"
import { createAuditLog } from "@/lib/audit"

export async function POST(request: Request) {
    let body: Record<string, unknown>
    try {
        body = await request.json()
    } catch {
        return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 })
    }

    const apiKey = typeof body.apiKey === "string" ? body.apiKey.trim() : ""
    const steamHex = typeof body.steamHex === "string" ? body.steamHex.trim() : ""
    const event = typeof body.event === "string" ? body.event.trim() : ""

    if (!apiKey || !steamHex || !event) {
        return NextResponse.json(
            { error: "apiKey, steamHex, and event are required" },
            { status: 400 }
        )
    }

    // Validate steamHex format (should be a hex string, e.g. "110000xxxxxxxxx")
    if (!/^[0-9a-f]{1,20}$/i.test(steamHex)) {
        return NextResponse.json({ error: "Invalid steamHex format" }, { status: 400 })
    }

    const server = await prisma.server.findUnique({ where: { apiKey } })
    if (!server) {
        return NextResponse.json({ error: "Invalid API key" }, { status: 403 })
    }

    if (event === "connected") {
        // Create a player session
        await prisma.playerSession.create({
            data: {
                steamHex,
                serverId: server.id,
            },
        })

        // Instantly get user ID from Steam lookup and update via pipeline
        const redis = await getRedis()
        if (redis) {
            const steamKey = getSteamLookupKey(server.id, steamHex)
            const userId = await redis.get(steamKey)

            if (userId) {
                const entryKey = getQueueEntryKey(server.id, userId)
                const raw = await redis.get(entryKey)
                if (raw) {
                    const entry: RedisQueueEntry = JSON.parse(raw)
                    // Only transition to connected from accepted status
                    if (entry.status === "accepted") {
                        entry.status = "connected"
                        entry.connectedAt = new Date().toISOString()
                        const pipeline = redis.pipeline()
                        pipeline.set(entryKey, JSON.stringify(entry), "EX", CONNECTED_ENTRY_TTL_SECONDS)
                        pipeline.zrem(getQueueZsetKey(server.id), userId)
                        // Refresh steam lookup TTL to cover connected entry lifetime
                        pipeline.expire(steamKey, CONNECTED_ENTRY_TTL_SECONDS)
                        await pipeline.exec()
                    } else {
                        console.warn(`[player-event] Skipped connected transition for ${steamHex}: entry status is "${entry.status}", expected "accepted"`)
                    }
                }
            }
        }

        // Notify clients about server status change
        await publishEnrichedQueueEvent({ type: "server:status", serverId: server.id, data: { status: server.status } })

        await createAuditLog({
            actorId: null,
            action: "player.connected",
            description: `Player ${steamHex} connected to server ${server.name}`,
            targetId: server.id,
            targetType: "server",
            metadata: { steamHex, serverId: server.id, serverName: server.name },
        })

        return NextResponse.json({ success: true })
    }

    if (event === "disconnected") {
        // Close the player session
        await prisma.playerSession.updateMany({
            where: {
                steamHex,
                serverId: server.id,
                disconnectedAt: null,
            },
            data: { disconnectedAt: new Date() },
        })

        // Remove queue entry
        const redis = await getRedis()
        if (redis) {
            const steamKey = getSteamLookupKey(server.id, steamHex)
            const userId = await redis.get(steamKey)

            if (userId) {
                const pipeline = redis.pipeline()
                pipeline.del(getQueueEntryKey(server.id, userId))
                pipeline.del(steamKey)
                pipeline.zrem(getQueueZsetKey(server.id), userId)
                await pipeline.exec()
            }
        }

        // Process queue so next person can join
        await processQueue(server.id)

        // Notify clients about server status and queue changes
        await publishEnrichedQueueEvent({ type: "server:status", serverId: server.id, data: { status: server.status } })
        await publishEnrichedQueueEvent({ type: "queue:update", serverId: server.id })

        await createAuditLog({
            actorId: null,
            action: "player.disconnected",
            description: `Player ${steamHex} disconnected from server ${server.name}`,
            targetId: server.id,
            targetType: "server",
            metadata: { steamHex, serverId: server.id, serverName: server.name },
        })

        return NextResponse.json({ success: true })
    }

    return NextResponse.json({ error: "Invalid event. Use 'connected' or 'disconnected'" }, { status: 400 })
}
