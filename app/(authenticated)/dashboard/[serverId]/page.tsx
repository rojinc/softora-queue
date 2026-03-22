import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { fetchDiscordRoles } from "@/lib/discord"
import { getRedis } from "@/lib/redis"
import { getRejoinPriority, getQueueEntryKey, getServerRestartKey, RedisQueueEntry, DEFAULT_OFFER_TIMEOUT_SECS, DEFAULT_JOIN_TIMEOUT_SECS, DEFAULT_REJOIN_WINDOW_SECS } from "@/lib/queue"
import { notFound } from "next/navigation"
import { ServerQueueClient } from "./ServerQueueClient"

function computeRemainingSeconds(timeoutMs: number, since: string | null | undefined): number | null {
    if (!since) return null
    const now = Date.now()
    return Math.max(0, Math.floor((timeoutMs - (now - new Date(since).getTime())) / 1000))
}

export default async function ServerQueuePage(props: { params: Promise<{ serverId: string }> }) {
    const session = await auth()
    if (!session?.user?.id) return null

    const { serverId } = await props.params

    const server = await prisma.server.findUnique({
        where: { id: serverId },
        include: {
            queues: { orderBy: { priority: "asc" } },
        },
    })

    if (!server) notFound()

    // Get user's current queue entry from Redis
    let queueEntry: RedisQueueEntry | null = null
    const redis = await getRedis()

    if (redis) {
        const raw = await redis.get(getQueueEntryKey(serverId, session.user.id))
        if (raw) {
            queueEntry = JSON.parse(raw)
        }
    }

    // Get user's Discord roles to show matching queue types
    const user = await prisma.user.findUnique({
        where: { id: session.user.id },
        select: { discordId: true, steamHex: true },
    })

    let userRoles: string[] = []
    if (user?.discordId) {
        userRoles = await fetchDiscordRoles(user.discordId)
    }

    // Determine which queue type the user would enter
    let matchedQueue: { name: string; priority: number } | null = null
    for (const queue of server.queues) {
        if (userRoles.includes(queue.discordRoleId)) {
            matchedQueue = { name: queue.name, priority: queue.priority }
            break
        }
    }

    // Check for rejoin priority
    let hasRejoinPriority = false
    if (user?.steamHex) {
        const rejoinPriority = await getRejoinPriority(user.steamHex, serverId)
        hasRejoinPriority = rejoinPriority !== null
    }

    const offerTimeoutMs = (server.offerTimeoutSecs ?? DEFAULT_OFFER_TIMEOUT_SECS) * 1000
    const joinTimeoutMs = (server.joinTimeoutSecs ?? DEFAULT_JOIN_TIMEOUT_SECS) * 1000

    // Check for active/recent player session (for playing/reconnect status)
    let initialPlayerSession: {
        status: "connected" | "recently_disconnected"
        connectedAt: string
        disconnectedAt: string | null
        rejoinExpiresAt: string | null
    } | null = null

    if (!queueEntry && user?.steamHex) {
        const activeSession = await prisma.playerSession.findFirst({
            where: { steamHex: user.steamHex, serverId, disconnectedAt: null },
            orderBy: { connectedAt: "desc" },
        })

        if (activeSession) {
            initialPlayerSession = {
                status: "connected",
                connectedAt: activeSession.connectedAt.toISOString(),
                disconnectedAt: null,
                rejoinExpiresAt: null,
            }
        } else {
            const rejoinWindowMs = (server.rejoinWindowSecs ?? DEFAULT_REJOIN_WINDOW_SECS) * 1000
            // eslint-disable-next-line react-hooks/purity -- this timestamp is only used for server-side query windowing
            const cutoff = new Date(Date.now() - rejoinWindowMs)

            // If the server restarted after the cutoff, use the restart
            // timestamp so pre-restart disconnects don't show rejoin UI.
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
                where: { steamHex: user.steamHex, serverId, disconnectedAt: { gte: effectiveCutoff } },
                orderBy: { disconnectedAt: "desc" },
            })

            if (recentSession?.disconnectedAt) {
                initialPlayerSession = {
                    status: "recently_disconnected",
                    connectedAt: recentSession.connectedAt.toISOString(),
                    disconnectedAt: recentSession.disconnectedAt.toISOString(),
                    rejoinExpiresAt: new Date(recentSession.disconnectedAt.getTime() + rejoinWindowMs).toISOString(),
                }
            }
        }
    }

    return (
        <div className="w-full max-w-3xl animate-in fade-in zoom-in-95 duration-500 ease-out">
            <ServerQueueClient
                server={{ id: server.id, name: server.name, slots: server.slots, status: server.status }}
                queueTypes={matchedQueue ? [matchedQueue] : []}
                matchedQueue={matchedQueue}
                hasRejoinPriority={hasRejoinPriority}
                initialEntry={queueEntry ? {
                    id: queueEntry.id,
                    status: queueEntry.status,
                    priority: queueEntry.priority,
                    queueName: queueEntry.queueName,
                    joinedAt: queueEntry.joinedAt,
                    offeredAt: queueEntry.offeredAt ?? null,
                    acceptedAt: queueEntry.acceptedAt ?? null,
                    connectedAt: queueEntry.connectedAt ?? null,
                    offerRemainingSeconds: queueEntry.status === "offered"
                        ? computeRemainingSeconds(offerTimeoutMs, queueEntry.offeredAt)
                        : null,
                    joinRemainingSeconds: queueEntry.status === "accepted"
                        ? computeRemainingSeconds(joinTimeoutMs, queueEntry.acceptedAt)
                        : null,
                } : null}
                initialPlayerSession={initialPlayerSession}
                hasSteamHex={!!user?.steamHex}
            />
        </div>
    )
}
