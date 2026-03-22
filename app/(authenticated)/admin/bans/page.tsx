import { prisma } from "@/lib/prisma"
import { BansListClient } from "./BansListClient"

const PAGE_SIZE = 15

export default async function AdminBansPage() {
    const [activeBans, totalBans, recentFlags] = await Promise.all([
        prisma.ban.count({
            where: {
                active: true,
                OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
            },
        }),
        prisma.ban.count(),
        prisma.userFlag.count({ where: { resolved: false } }),
    ])

    const { bans, total } = await getBansData(1, PAGE_SIZE, "active")

    return (
        <div className="flex flex-col gap-6 w-full">
            <div>
                <h1 className="text-3xl font-bold tracking-tight text-white mb-2">
                    Ban Management
                </h1>
                <p className="text-chrome-400">
                    View and manage all issued bans across the platform.
                </p>
            </div>

            {/* Stats */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                <div className="bg-black/30 border border-white/10 rounded-lg p-4">
                    <p className="text-xs text-chrome-500 uppercase tracking-wider font-semibold mb-1">Active Bans</p>
                    <p className="text-2xl font-bold text-red-400">{activeBans}</p>
                </div>
                <div className="bg-black/30 border border-white/10 rounded-lg p-4">
                    <p className="text-xs text-chrome-500 uppercase tracking-wider font-semibold mb-1">Total Bans</p>
                    <p className="text-2xl font-bold text-white">{totalBans}</p>
                </div>
                <div className="bg-black/30 border border-white/10 rounded-lg p-4">
                    <p className="text-xs text-chrome-500 uppercase tracking-wider font-semibold mb-1">Unresolved Flags</p>
                    <p className="text-2xl font-bold text-brand-gold">{recentFlags}</p>
                </div>
            </div>

            <div className="bg-black/30 border border-brand-gold/20 rounded-lg overflow-hidden">
                <BansListClient
                    initialBans={bans}
                    initialTotal={total}
                    pageSize={PAGE_SIZE}
                />
            </div>
        </div>
    )
}

async function getBansData(page: number, pageSize: number, filter: "active" | "expired" | "all") {
    const where = filter === "active"
        ? { active: true, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] }
        : filter === "expired"
            ? { OR: [{ active: false }, { expiresAt: { lte: new Date() } }] }
            : {}

    const [bans, total] = await Promise.all([
        prisma.ban.findMany({
            where,
            include: {
                user: { select: { id: true, name: true, image: true, discordId: true, steamHex: true } },
                issuedBy: { select: { name: true } },
                liftedBy: { select: { name: true } },
            },
            orderBy: { createdAt: "desc" },
            skip: (page - 1) * pageSize,
            take: pageSize,
        }),
        prisma.ban.count({ where }),
    ])

    return {
        bans: bans.map(b => ({
            ...b,
            createdAt: b.createdAt.toISOString(),
            expiresAt: b.expiresAt?.toISOString() ?? null,
            liftedAt: b.liftedAt?.toISOString() ?? null,
        })),
        total,
    }
}
