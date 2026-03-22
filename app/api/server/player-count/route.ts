import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getRedis } from "@/lib/redis"
import { getActivePlayerCount, getQueueZsetKey } from "@/lib/queue"

export async function GET(request: Request) {
    const { searchParams } = new URL(request.url)
    const apiKey = searchParams.get("apiKey")

    if (!apiKey) {
        return NextResponse.json({ error: "apiKey is required" }, { status: 400 })
    }

    const server = await prisma.server.findUnique({ where: { apiKey } })
    if (!server) {
        return NextResponse.json({ error: "Invalid API key" }, { status: 403 })
    }

    // Fetch player count and queue count in parallel
    const redis = await getRedis()
    const [playerCount, queueCount] = await Promise.all([
        getActivePlayerCount(server.id),
        redis ? redis.zcard(getQueueZsetKey(server.id)) : Promise.resolve(null),
    ])

    return NextResponse.json({
        serverName: server.name,
        playerCount,
        maxSlots: server.slots,
        queueCount,
        ...(queueCount === null && { redisAvailable: false }),
    })
}
