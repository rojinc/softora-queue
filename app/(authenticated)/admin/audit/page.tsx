import { auth } from "@/auth"
import { redirect } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { AuditLogClient } from "./AuditLogClient"

const PAGE_SIZE = 25

export default async function AdminAuditPage() {
    const session = await auth()
    if (!session?.user?.isAdmin) redirect("/admin/tickets")

    const [totalLogs, todayCount, categoryBreakdown] = await Promise.all([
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
    ])

    // Initial data
    const logs = await prisma.auditLog.findMany({
        include: {
            actor: { select: { id: true, name: true, image: true } },
        },
        orderBy: { createdAt: "desc" },
        take: PAGE_SIZE,
    })

    const categoryStats = categoryBreakdown.reduce(
        (acc, c) => ({ ...acc, [c.category]: c._count }),
        {} as Record<string, number>,
    )

    return (
        <div className="flex flex-col gap-6 w-full">
            <div>
                <h1 className="text-3xl font-bold tracking-tight text-white mb-2">
                    Audit Logs
                </h1>
                <p className="text-chrome-400">
                    Comprehensive record of all administrative actions with full traceability.
                </p>
            </div>

            {/* Stats */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="bg-black/30 border border-white/10 rounded-lg p-4">
                    <p className="text-xs text-chrome-500 uppercase tracking-wider font-semibold mb-1">Total Events</p>
                    <p className="text-2xl font-bold text-white">{totalLogs}</p>
                </div>
                <div className="bg-black/30 border border-white/10 rounded-lg p-4">
                    <p className="text-xs text-chrome-500 uppercase tracking-wider font-semibold mb-1">Today</p>
                    <p className="text-2xl font-bold text-brand-gold">{todayCount}</p>
                </div>
                <div className="bg-black/30 border border-white/10 rounded-lg p-4">
                    <p className="text-xs text-chrome-500 uppercase tracking-wider font-semibold mb-1">Moderation</p>
                    <p className="text-2xl font-bold text-red-400">{categoryStats.moderation || 0}</p>
                </div>
                <div className="bg-black/30 border border-white/10 rounded-lg p-4">
                    <p className="text-xs text-chrome-500 uppercase tracking-wider font-semibold mb-1">Categories</p>
                    <p className="text-2xl font-bold text-chrome-300">{categoryBreakdown.length}</p>
                </div>
            </div>

            <AuditLogClient
                initialLogs={logs.map(l => ({
                    ...l,
                    createdAt: l.createdAt.toISOString(),
                    metadata: l.metadata ? JSON.parse(l.metadata) : null,
                }))}
                initialTotal={totalLogs}
                pageSize={PAGE_SIZE}
            />
        </div>
    )
}
