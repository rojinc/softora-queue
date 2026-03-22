import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getRedis } from "@/lib/redis"
import {
    getServerTimingConfig,
    getSteamLookupKey,
    getQueueEntryKey,
    getQueueZsetKey,
    getActivePlayerCount,
    RedisQueueEntry,
    resolveServerStatus,
} from "@/lib/queue"

export async function GET(request: Request) {
    const { searchParams } = new URL(request.url)
    const apiKey = searchParams.get("apiKey")
    const steamHex = searchParams.get("steamHex")
    const discordId = searchParams.get("discordId")

    if (!apiKey) {
        return NextResponse.json({ error: "apiKey is required" }, { status: 400 })
    }

    // At least one identifier is required
    if (!steamHex && !discordId) {
        return NextResponse.json({ error: "steamHex or discordId is required" }, { status: 400 })
    }

    // Validate steamHex format if provided (should be a hex string)
    if (steamHex && !/^[0-9a-f]{1,20}$/i.test(steamHex)) {
        return NextResponse.json({ error: "Invalid steamHex format" }, { status: 400 })
    }

    // Validate discordId format if provided (should be a numeric snowflake)
    if (discordId && !/^\d{17,20}$/.test(discordId)) {
        return NextResponse.json({ error: "Invalid discordId format" }, { status: 400 })
    }

    const server = await prisma.server.findUnique({
        where: { apiKey },
        select: { id: true, name: true, status: true, lastHeartbeatAt: true, apiKey: true, slots: true },
    })
    if (!server) {
        return NextResponse.json({ error: "Invalid API key" }, { status: 403 })
    }

    // Resolve effective status (auto-marks offline if heartbeat is stale)
    const effectiveStatus = await resolveServerStatus(server)

    // Block connections when server is not accepting players
    if (effectiveStatus === "restarting") {
        return NextResponse.json({ allowed: false, reason: "server_restarting" })
    }
    if (effectiveStatus === "offline") {
        return NextResponse.json({ allowed: false, reason: "server_offline" })
    }
    if (effectiveStatus === "maintenance") {
        return NextResponse.json({ allowed: false, reason: "server_maintenance" })
    }

    const redis = await getRedis()
    if (!redis) {
        return NextResponse.json({ allowed: false, reason: "service_unavailable" })
    }

    // ── Resolve userId from steamHex (primary lookup path) ──
    let userId: string | null = null

    if (steamHex) {
        const steamKey = getSteamLookupKey(server.id, steamHex)
        userId = await redis.get(steamKey)
    }

    // If no userId found via steam, try looking up by discordId in the DB
    if (!userId && discordId) {
        const user = await prisma.user.findFirst({
            where: { discordId },
            select: { id: true },
        })
        if (user) {
            userId = user.id
        }
    }

    if (!userId) {
        return NextResponse.json({ allowed: false, reason: "not_in_queue" })
    }

    // ── Check queue entry ──
    const entryKey = getQueueEntryKey(server.id, userId)
    const raw = await redis.get(entryKey)

    if (!raw) {
        return NextResponse.json({ allowed: false, reason: "not_in_queue" })
    }

    const entry: RedisQueueEntry = JSON.parse(raw)

    if (entry.status !== "accepted") {
        return NextResponse.json({ allowed: false, reason: "not_accepted" })
    }

    // Check if accepted within the join timeout window
    if (entry.acceptedAt) {
        const elapsed = Date.now() - new Date(entry.acceptedAt).getTime()
        const config = await getServerTimingConfig(server.id)
        if (elapsed > config.joinTimeoutMs) {
            const pipeline = redis.pipeline()
            pipeline.del(entryKey)
            if (steamHex) pipeline.del(getSteamLookupKey(server.id, steamHex))
            pipeline.zrem(getQueueZsetKey(server.id), userId)
            await pipeline.exec()

            return NextResponse.json({ allowed: false, reason: "join_expired" })
        }
    }

    // ── Cross-validate identities against the portal user record ──
    // If the FiveM client sent a discordId, verify it matches the portal account
    // If the FiveM client sent a steamHex, verify it matches the portal account
    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { discordId: true, steamHex: true },
    })

    if (!user) {
        return NextResponse.json({ allowed: false, reason: "not_in_queue" })
    }

    // Check Discord identity match (if discordId was provided by FiveM)
    if (discordId && user.discordId && user.discordId !== discordId) {
        return NextResponse.json({
            allowed: false,
            reason: "mismatch_discord",
        })
    }

    // Check Steam identity match (if steamHex was provided and user has one on file)
    if (steamHex && user.steamHex && user.steamHex.toLowerCase() !== steamHex.toLowerCase()) {
        return NextResponse.json({
            allowed: false,
            reason: "mismatch_steam",
        })
    }

    // Check if the server has capacity — if the FiveM server is already full,
    // deny entry gracefully instead of letting the player hit a raw connection error
    const activeCount = await getActivePlayerCount(server.id)
    if (activeCount >= server.slots) {
        return NextResponse.json({ allowed: false, reason: "server_full" })
    }

    return NextResponse.json({ allowed: true })
}
