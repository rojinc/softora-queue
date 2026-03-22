import { prisma } from "@/lib/prisma"
import { UsersTable } from "@/components/admin/UsersTable"
import { FlaggedUsersSection } from "@/components/admin/FlaggedUsersSection"

const PAGE_SIZE = 15

export default async function AdminUsersPage() {
    const [users, total, adminCount, moderatorCount, flaggedUsers] = await Promise.all([
        prisma.user.findMany({
            orderBy: { createdAt: "desc" },
            take: PAGE_SIZE,
        }),
        prisma.user.count(),
        prisma.user.count({ where: { isAdmin: true } }),
        prisma.user.count({ where: { isModerator: true, isAdmin: false } }),
        prisma.userFlag.findMany({
            where: { resolved: false },
            include: {
                user: { select: { id: true, name: true, image: true, discordId: true, steamHex: true } },
            },
            orderBy: { createdAt: "desc" },
            take: 50,
        }),
    ])

    const flaggedCount = flaggedUsers.length

    return (
        <div className="flex flex-col gap-6 w-full">
            <div>
                <h1 className="text-3xl font-bold tracking-tight text-white mb-2">
                    User Management
                </h1>
                <p className="text-chrome-400">
                    View and manage all registered users in the system.
                </p>
            </div>

            {/* Stats summary */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
                <div className="bg-black/30 border border-white/10 rounded-lg p-4">
                    <p className="text-xs text-chrome-500 uppercase tracking-wider font-semibold mb-1">Total Users</p>
                    <p className="text-2xl font-bold text-white">{total}</p>
                </div>
                <div className="bg-black/30 border border-white/10 rounded-lg p-4">
                    <p className="text-xs text-chrome-500 uppercase tracking-wider font-semibold mb-1">Administrators</p>
                    <p className="text-2xl font-bold text-brand-gold">{adminCount}</p>
                </div>
                <div className="bg-black/30 border border-white/10 rounded-lg p-4">
                    <p className="text-xs text-chrome-500 uppercase tracking-wider font-semibold mb-1">Moderators</p>
                    <p className="text-2xl font-bold text-blue-400">{moderatorCount}</p>
                </div>
                <div className="bg-black/30 border border-white/10 rounded-lg p-4">
                    <p className="text-xs text-chrome-500 uppercase tracking-wider font-semibold mb-1">Players</p>
                    <p className="text-2xl font-bold text-chrome-300">{total - adminCount - moderatorCount}</p>
                </div>
                <div className="bg-black/30 border border-white/10 rounded-lg p-4">
                    <p className="text-xs text-chrome-500 uppercase tracking-wider font-semibold mb-1">Flagged Users</p>
                    <p className={`text-2xl font-bold ${flaggedCount > 0 ? "text-red-400" : "text-chrome-500"}`}>{flaggedCount}</p>
                </div>
            </div>

            {/* Flagged Users Section */}
            {flaggedCount > 0 && (
                <FlaggedUsersSection
                    flags={flaggedUsers.map(f => ({
                        id: f.id,
                        type: f.type,
                        severity: f.severity,
                        message: f.message,
                        metadata: f.metadata as Record<string, unknown> | null,
                        createdAt: f.createdAt.toISOString(),
                        user: f.user,
                    }))}
                />
            )}

            <div className="bg-black/30 border border-brand-gold/20 rounded-lg overflow-hidden">
                <UsersTable
                    initialUsers={users}
                    initialTotal={total}
                    pageSize={PAGE_SIZE}
                />
            </div>
        </div>
    )
}
