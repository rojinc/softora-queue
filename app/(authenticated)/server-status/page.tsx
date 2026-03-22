import { prisma } from "@/lib/prisma"
import { auth } from "@/auth"
import { fetchDiscordRoles } from "@/lib/discord"
import { getRedis } from "@/lib/redis"
import { getActivePlayerCount, getQueueZsetKey } from "@/lib/queue"
import { ServerStatusClient } from "./ServerStatusClient"

// ─── Data fetching ───────────────────────────────────────

async function getServerStatuses() {
    const servers = await prisma.server.findMany({
        select: {
            id: true,
            name: true,
            slots: true,
            status: true,
            allowlistEnabled: true,
            queues: { select: { name: true, priority: true, discordRoleId: true }, orderBy: { priority: "asc" } },
        },
        orderBy: { createdAt: "asc" },
    })

    const redis = await getRedis()

    const enriched = await Promise.all(
        servers.map(async (s) => {
            const [playerCount, queueCount] = await Promise.all([
                getActivePlayerCount(s.id),
                redis ? redis.zcard(getQueueZsetKey(s.id)) : Promise.resolve(0),
            ])
            return { ...s, playerCount, queueCount }
        })
    )

    return enriched
}

async function checkRedisHealth(): Promise<{ ok: boolean; latencyMs: number | null }> {
    try {
        const redis = await getRedis()
        if (!redis) return { ok: false, latencyMs: null }
        const start = Date.now()
        await redis.ping()
        return { ok: true, latencyMs: Date.now() - start }
    } catch {
        return { ok: false, latencyMs: null }
    }
}

async function checkDatabaseHealth(): Promise<{ ok: boolean; latencyMs: number | null }> {
    try {
        const start = Date.now()
        await prisma.$queryRaw`SELECT 1`
        return { ok: true, latencyMs: Date.now() - start }
    } catch {
        return { ok: false, latencyMs: null }
    }
}

// ─── Page ────────────────────────────────────────────────

export default async function ServerStatusPage() {
    const session = await auth()
    const [servers, redisHealth, dbHealth] = await Promise.all([
        getServerStatuses(),
        checkRedisHealth(),
        checkDatabaseHealth(),
    ])

    // Fetch user's Discord roles to filter queue tiers
    let userRoleSet = new Set<string>()
    if (session?.user?.id) {
        const statusUser = await prisma.user.findUnique({
            where: { id: session.user.id },
            select: { discordId: true },
        })
        if (statusUser?.discordId) {
            const roles = await fetchDiscordRoles(statusUser.discordId)
            userRoleSet = new Set(roles)
        }
    }

    // Filter queues per server to only show tiers the user qualifies for
    const filteredServers = servers.map((s) => ({
        ...s,
        queues: s.queues
            .filter((q) => userRoleSet.has(q.discordRoleId))
            .map(({ name, priority }) => ({ name, priority })),
    }))

    return (
        <ServerStatusClient
            servers={filteredServers}
            redisHealth={redisHealth}
            dbHealth={dbHealth}
        />
    )
}
