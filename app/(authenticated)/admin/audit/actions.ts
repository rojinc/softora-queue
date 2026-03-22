"use server"

import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"

async function requireAdmin() {
    const session = await auth()
    if (!session?.user?.isAdmin) throw new Error("Unauthorized")
    return session
}

export type AuditLogFilter = {
    category?: string
    action?: string
    actorId?: string
    targetId?: string
    search?: string
    dateFrom?: string
    dateTo?: string
}

export type AuditLogSort = {
    field: "createdAt" | "action" | "category"
    direction: "asc" | "desc"
}

export async function getAuditLogs(
    page: number,
    pageSize: number,
    filters?: AuditLogFilter,
    sort?: AuditLogSort,
) {
    await requireAdmin()

    const safePage = Math.max(1, Math.floor(page) || 1)
    const safePageSize = Math.min(100, Math.max(1, Math.floor(pageSize) || 25))

    // Build where clause
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const where: Record<string, any> = {}

    if (filters?.category && filters.category !== "all") {
        where.category = filters.category
    }
    if (filters?.action && filters.action !== "all") {
        where.action = filters.action
    }
    if (filters?.actorId) {
        where.actorId = filters.actorId
    }
    if (filters?.targetId) {
        where.targetId = filters.targetId
    }
    if (filters?.search?.trim()) {
        const s = filters.search.trim()
        where.OR = [
            { description: { contains: s } },
            { action: { contains: s } },
            { ipAddress: { contains: s } },
            { metadata: { contains: s } },
        ]
    }
    if (filters?.dateFrom || filters?.dateTo) {
        where.createdAt = {}
        if (filters?.dateFrom) where.createdAt.gte = new Date(filters.dateFrom)
        if (filters?.dateTo) {
            const to = new Date(filters.dateTo)
            to.setHours(23, 59, 59, 999)
            where.createdAt.lte = to
        }
    }

    const orderBy = sort
        ? { [sort.field]: sort.direction }
        : { createdAt: "desc" as const }

    const [logs, total] = await Promise.all([
        prisma.auditLog.findMany({
            where,
            include: {
                actor: { select: { id: true, name: true, image: true } },
            },
            orderBy,
            skip: (safePage - 1) * safePageSize,
            take: safePageSize,
        }),
        prisma.auditLog.count({ where }),
    ])

    return {
        logs: logs.map(l => ({
            ...l,
            createdAt: l.createdAt.toISOString(),
            metadata: l.metadata ? JSON.parse(l.metadata) : null,
        })),
        total,
    }
}

export async function getAuditLogStats() {
    await requireAdmin()

    const [total, todayCount, categories, recentActors] = await Promise.all([
        prisma.auditLog.count(),
        prisma.auditLog.count({
            where: {
                createdAt: { gte: new Date(new Date().setHours(0, 0, 0, 0)) },
            },
        }),
        prisma.auditLog.groupBy({
            by: ["category"],
            _count: true,
            orderBy: { _count: { category: "desc" } },
        }),
        prisma.auditLog.groupBy({
            by: ["actorId"],
            _count: true,
            orderBy: { _count: { actorId: "desc" } },
            take: 5,
            where: { actorId: { not: null } },
        }),
    ])

    return { total, todayCount, categories, recentActors }
}

export async function getDistinctActions() {
    await requireAdmin()

    const actions = await prisma.auditLog.groupBy({
        by: ["action"],
        _count: true,
        orderBy: { _count: { action: "desc" } },
    })

    return actions.map(a => ({ action: a.action, count: a._count }))
}
