"use server"

import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"

async function requireAdmin() {
    const session = await auth()
    if (!session?.user?.isAdmin) throw new Error("Unauthorized")
    return session
}

async function requireStaff() {
    const session = await auth()
    if (!session?.user?.isAdmin && !session?.user?.isModerator) throw new Error("Unauthorized")
    return session
}

export async function getOverviewStats() {
    await requireStaff()

    const now = new Date()
    const twentyFourHoursAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000)
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)

    try {
    const [
        totalUsers,
        newUsersToday,
        newUsersWeek,
        totalBans,
        activeBans,
        permanentBans,
        bansThisWeek,
        unresolvedFlags,
        criticalFlags,
        totalFlags,
        totalServers,
        onlineServers,
        activeQueueEntries,
        totalAuditLogs,
        recentAuditLogs,
        recentBans,
        recentFlags,
        usersWithSteam,
    ] = await Promise.all([
        prisma.user.count(),
        prisma.user.count({ where: { createdAt: { gte: twentyFourHoursAgo } } }),
        prisma.user.count({ where: { createdAt: { gte: sevenDaysAgo } } }),
        prisma.ban.count(),
        prisma.ban.count({ where: { active: true } }),
        prisma.ban.count({ where: { active: true, expiresAt: null } }),
        prisma.ban.count({ where: { createdAt: { gte: sevenDaysAgo } } }),
        prisma.userFlag.count({ where: { resolved: false } }),
        prisma.userFlag.count({ where: { resolved: false, severity: "critical" } }),
        prisma.userFlag.count(),
        prisma.server.count(),
        prisma.server.count({ where: { status: "online" } }),
        prisma.queueEntry.count(),
        prisma.auditLog.count({ where: { createdAt: { gte: sevenDaysAgo } } }),
        // Recent audit logs (last 8)
        prisma.auditLog.findMany({
            orderBy: { createdAt: "desc" },
            take: 8,
            include: {
                actor: { select: { id: true, name: true, image: true } },
            },
        }),
        // Recent bans (last 5)
        prisma.ban.findMany({
            where: { active: true },
            orderBy: { createdAt: "desc" },
            take: 5,
            include: {
                user: { select: { id: true, name: true, image: true, discordId: true, steamHex: true } },
                issuedBy: { select: { name: true } },
            },
        }),
        // Unresolved flags (up to 10)
        prisma.userFlag.findMany({
            where: { resolved: false },
            orderBy: [{ severity: "desc" }, { createdAt: "desc" }],
            take: 10,
            include: {
                user: { select: { id: true, name: true, image: true, discordId: true, steamHex: true } },
            },
        }),
        prisma.user.count({ where: { steamHex: { not: null } } }),
    ])

    return {
        users: {
            total: totalUsers,
            newToday: newUsersToday,
            newThisWeek: newUsersWeek,
            withSteam: usersWithSteam,
        },
        bans: {
            total: totalBans,
            active: activeBans,
            permanent: permanentBans,
            thisWeek: bansThisWeek,
        },
        flags: {
            total: totalFlags,
            unresolved: unresolvedFlags,
            critical: criticalFlags,
        },
        servers: {
            total: totalServers,
            online: onlineServers,
        },
        queue: {
            active: activeQueueEntries,
        },
        audit: {
            thisWeek: totalAuditLogs,
        },
        recentAuditLogs: recentAuditLogs.map(l => ({
            ...l,
            createdAt: l.createdAt.toISOString(),
            metadata: null,
        })),
        recentBans: recentBans.map(b => ({
            ...b,
            createdAt: b.createdAt.toISOString(),
            expiresAt: b.expiresAt?.toISOString() ?? null,
            liftedAt: b.liftedAt?.toISOString() ?? null,
            updatedAt: b.updatedAt.toISOString(),
        })),
        recentFlags: recentFlags.map(f => ({
            ...f,
            createdAt: f.createdAt.toISOString(),
            updatedAt: f.updatedAt.toISOString(),
            metadata: f.metadata ? JSON.parse(f.metadata) : null,
            resolvedAt: f.resolvedAt?.toISOString() ?? null,
        })),
    }
    } catch (error) {
        console.error("[admin-overview] Failed to fetch overview stats:", error instanceof Error ? error.message : error)
        // Return zeroed-out data so the page renders instead of crashing
        return {
            users: { total: 0, newToday: 0, newThisWeek: 0, withSteam: 0 },
            bans: { total: 0, active: 0, permanent: 0, thisWeek: 0 },
            flags: { total: 0, unresolved: 0, critical: 0 },
            servers: { total: 0, online: 0 },
            queue: { active: 0 },
            audit: { thisWeek: 0 },
            recentAuditLogs: [],
            recentBans: [],
            recentFlags: [],
            _error: "Database temporarily unavailable",
        }
    }
}
