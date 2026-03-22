import { NextResponse } from "next/server"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { getRedis } from "@/lib/redis"
import {
    getActivePlayerCount,
    getQueueEntryKey,
    getQueueZsetKey,
    RedisQueueEntry,
    getServerTimingConfig,
    getServerRestartKey,
    DEFAULT_OFFER_TIMEOUT_SECS,
    DEFAULT_JOIN_TIMEOUT_SECS,
    resolveServerStatus,
} from "@/lib/queue"

function computeRemaining(entry: RedisQueueEntry, offerTimeoutMs: number, joinTimeoutMs: number) {
    const now = Date.now()
    let offerRemainingSeconds: number | null = null
    let joinRemainingSeconds: number | null = null

    if (entry.status === "offered" && entry.offeredAt) {
        const elapsed = now - new Date(entry.offeredAt).getTime()
        offerRemainingSeconds = Math.max(0, Math.floor((offerTimeoutMs - elapsed) / 1000))
    }
    if (entry.status === "accepted" && entry.acceptedAt) {
        const elapsed = now - new Date(entry.acceptedAt).getTime()
        joinRemainingSeconds = Math.max(0, Math.floor((joinTimeoutMs - elapsed) / 1000))
    }

    return { offerRemainingSeconds, joinRemainingSeconds }
}

export async function GET(request: Request) {
    const session = await auth()
    if (!session?.user?.id) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const { searchParams } = new URL(request.url)
    const serverId = searchParams.get("serverId")

    const redis = await getRedis()
    if (!redis) {
        return NextResponse.json({ error: "Redis not available" }, { status: 500 })
    }

    // If no serverId, return all queue entries for this user
    if (!serverId) {
        // Use SCAN instead of KEYS for production safety
        const userEntryKeys: string[] = await new Promise((resolve, reject) => {
            const keys: string[] = []
            const stream = redis.scanStream({ match: `queue:entry:*:${session.user.id}`, count: 100 })
            stream.on("data", (batch: string[]) => keys.push(...batch))
            stream.on("end", () => resolve(keys))
            stream.on("error", reject)
        })

        const enriched = await Promise.all(
            userEntryKeys.map(async (key) => {
                const sId = key.split(":")[2]
                const config = await getServerTimingConfig(sId)

                const raw = await redis.get(key)
                if (!raw) return null

                const entry: RedisQueueEntry = JSON.parse(raw)

                // Get server name
                const server = await prisma.server.findUnique({
                    where: { id: sId },
                    select: { id: true, name: true, slots: true, status: true, lastHeartbeatAt: true, offerTimeoutSecs: true, joinTimeoutSecs: true }
                })

                if (!server) return null

                const effectiveStatus = await resolveServerStatus(server)

                const zKey = getQueueZsetKey(sId)
                const zRank = await redis.zrank(zKey, session.user.id)
                const totalWaiting = await redis.zcard(zKey)

                return {
                    ...entry,
                    ...computeRemaining(entry, config.offerTimeoutMs, config.joinTimeoutMs),
                    serverName: server.name,
                    serverStatus: effectiveStatus,
                    position: zRank !== null ? zRank + 1 : 0,
                    totalInQueue: totalWaiting,
                    offerTimeoutSecs: server.offerTimeoutSecs ?? DEFAULT_OFFER_TIMEOUT_SECS,
                    joinTimeoutSecs: server.joinTimeoutSecs ?? DEFAULT_JOIN_TIMEOUT_SECS,
                }
            })
        )

        return NextResponse.json({ entries: enriched.filter(Boolean) })
    }

    // Specific server queue status
    const entryKey = getQueueEntryKey(serverId, session.user.id)
    const raw = await redis.get(entryKey)

    if (!raw) {
        // Still return server-level data for dashboard cards
        const zKey = getQueueZsetKey(serverId)
        const [totalWaiting, activePlayers, serverRaw, user] = await Promise.all([
            redis.zcard(zKey),
            getActivePlayerCount(serverId),
            prisma.server.findUnique({
                where: { id: serverId },
                select: { id: true, name: true, status: true, lastHeartbeatAt: true, rejoinWindowSecs: true }
            }),
            prisma.user.findUnique({
                where: { id: session.user.id },
                select: { steamHex: true },
            }),
        ])

        const effectiveStatusNoEntry = serverRaw ? await resolveServerStatus(serverRaw) : "online"
        const rejoinWindowMs = (serverRaw?.rejoinWindowSecs ?? 300) * 1000

        // Check for active/recent player session when no queue entry exists
        let playerSession: {
            status: "connected" | "recently_disconnected"
            connectedAt: string
            disconnectedAt: string | null
            rejoinExpiresAt: string | null
        } | null = null

        if (user?.steamHex) {
            const activeSession = await prisma.playerSession.findFirst({
                where: { steamHex: user.steamHex, serverId, disconnectedAt: null },
                orderBy: { connectedAt: "desc" },
            })

            if (activeSession) {
                playerSession = {
                    status: "connected",
                    connectedAt: activeSession.connectedAt.toISOString(),
                    disconnectedAt: null,
                    rejoinExpiresAt: null,
                }
            } else {
                const cutoff = new Date(Date.now() - rejoinWindowMs)

                // If server restarted after the cutoff, use the restart
                // timestamp so pre-restart disconnects don't show rejoin UI.
                let effectiveCutoff = cutoff
                if (serverRaw) {
                    const restartTs = await redis.get(getServerRestartKey(serverRaw.id))
                    if (restartTs) {
                        const restartDate = new Date(parseInt(restartTs, 10))
                        if (restartDate > effectiveCutoff) {
                            effectiveCutoff = restartDate
                        }
                    }
                }

                const recentSession = await prisma.playerSession.findFirst({
                    where: { steamHex: user.steamHex, serverId, disconnectedAt: { gte: effectiveCutoff } },
                    orderBy: { disconnectedAt: "desc" },
                })

                if (recentSession?.disconnectedAt) {
                    playerSession = {
                        status: "recently_disconnected",
                        connectedAt: recentSession.connectedAt.toISOString(),
                        disconnectedAt: recentSession.disconnectedAt.toISOString(),
                        rejoinExpiresAt: new Date(recentSession.disconnectedAt.getTime() + rejoinWindowMs).toISOString(),
                    }
                }
            }
        }

        return NextResponse.json({
            entry: null,
            playerSession,
            serverStatus: effectiveStatusNoEntry,
            serverPlayerCount: activePlayers,
            serverQueueCount: totalWaiting,
        })
    }

    const entry: RedisQueueEntry = JSON.parse(raw)

    const zKey = getQueueZsetKey(serverId)
    const [zRank, totalWaiting, activePlayers, server] = await Promise.all([
        redis.zrank(zKey, session.user.id),
        redis.zcard(zKey),
        getActivePlayerCount(serverId),
        prisma.server.findUnique({
            where: { id: serverId },
            select: { id: true, name: true, slots: true, status: true, lastHeartbeatAt: true, offerTimeoutSecs: true, joinTimeoutSecs: true }
        }),
    ])

    if (!server) {
        return NextResponse.json({ entry: null })
    }

    const effectiveStatusEntry = await resolveServerStatus(server)

    const offerTimeoutMs = (server.offerTimeoutSecs ?? DEFAULT_OFFER_TIMEOUT_SECS) * 1000
    const joinTimeoutMs = (server.joinTimeoutSecs ?? DEFAULT_JOIN_TIMEOUT_SECS) * 1000

    return NextResponse.json({
        entry: {
            ...entry,
            ...computeRemaining(entry, offerTimeoutMs, joinTimeoutMs),
            serverName: server.name,
            serverStatus: effectiveStatusEntry,
            position: entry.status === "waiting" && zRank !== null ? zRank + 1 : 0,
            totalInQueue: totalWaiting,
            activePlayers,
            offerTimeoutSecs: server.offerTimeoutSecs ?? DEFAULT_OFFER_TIMEOUT_SECS,
            joinTimeoutSecs: server.joinTimeoutSecs ?? DEFAULT_JOIN_TIMEOUT_SECS,
        },
        // Always include top-level counts for dashboard cards
        serverStatus: effectiveStatusEntry,
        serverPlayerCount: activePlayers,
        serverQueueCount: totalWaiting,
    })
}
