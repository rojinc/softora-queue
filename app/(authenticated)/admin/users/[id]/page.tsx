import { redirect } from "next/navigation"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import Link from "next/link"
import Image from "next/image"
import { UserProfileActions } from "./UserProfileActions"
import { UserBanSection } from "./UserBanSection"

export default async function UserProfilePage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params
    const session = await auth()
    if (!session?.user?.id || (!session.user.isAdmin && !session.user.isModerator)) redirect("/")
    const viewerIsAdmin = session.user.isAdmin

    // DB Fetch
    const user = await prisma.user.findUnique({
        where: { id }
    })

    if (!user) {
        redirect("/admin/users")
    }

    // Fetch bans, flags, connection logs, player sessions, and active queue entries in parallel
    const [bans, flags, connectionLogs, connectionLogTotal, playerSessions, activeQueueEntries] = await Promise.all([
        prisma.ban.findMany({
            where: { userId: id },
            include: { issuedBy: { select: { name: true } }, liftedBy: { select: { name: true } } },
            orderBy: { createdAt: "desc" },
        }),
        prisma.userFlag.findMany({
            where: { userId: id },
            orderBy: { createdAt: "desc" },
        }),
        prisma.connectionLog.findMany({
            where: { userId: id },
            orderBy: { createdAt: "desc" },
            take: 50,
        }),
        prisma.connectionLog.count({ where: { userId: id } }),
        // Player sessions for play time stats (linked via steamHex)
        user.steamHex
            ? prisma.playerSession.findMany({
                where: { steamHex: user.steamHex },
                include: { server: { select: { name: true } } },
                orderBy: { connectedAt: "desc" },
            })
            : Promise.resolve([]),
        // Active queue entries across all servers
        prisma.queueEntry.findMany({
            where: { userId: id },
            include: { server: { select: { name: true } } },
        }),
    ])

    // Compute play time statistics
    const now = new Date()
    let totalPlayTimeMs = 0
    for (const s of playerSessions) {
        const end = s.disconnectedAt ?? now
        totalPlayTimeMs += end.getTime() - s.connectedAt.getTime()
    }

    const totalSessions = playerSessions.length
    const firstSession = playerSessions.length > 0 ? playerSessions[playerSessions.length - 1] : null
    const lastSession = playerSessions.length > 0 ? playerSessions[0] : null
    const isCurrentlyPlaying = playerSessions.some(s => !s.disconnectedAt)

    // Per-server breakdown
    const serverPlayTime: Record<string, { name: string; totalMs: number; sessions: number }> = {}
    for (const s of playerSessions) {
        const end = s.disconnectedAt ?? now
        const ms = end.getTime() - s.connectedAt.getTime()
        if (!serverPlayTime[s.serverId]) {
            serverPlayTime[s.serverId] = { name: s.server.name, totalMs: 0, sessions: 0 }
        }
        serverPlayTime[s.serverId].totalMs += ms
        serverPlayTime[s.serverId].sessions += 1
    }
    const serverBreakdown = Object.values(serverPlayTime).sort((a, b) => b.totalMs - a.totalMs)

    function formatDuration(ms: number) {
        const totalMinutes = Math.floor(ms / 60000)
        const hours = Math.floor(totalMinutes / 60)
        const minutes = totalMinutes % 60
        if (hours > 0) return `${hours}h ${minutes}m`
        return `${minutes}m`
    }

    return (
        <div className="flex flex-col gap-8 w-full animate-in fade-in duration-300">
            {/* Header & Back Button */}
            <div className="flex flex-col gap-4">
                <Link
                    href="/admin/users"
                    className="text-chrome-400 hover:text-white transition-colors text-sm flex items-center gap-2 w-fit"
                >
                    <span>←</span>
                    Back to Users
                </Link>
                <div className="flex flex-col sm:flex-row items-center sm:items-start gap-4 sm:gap-6">
                    {user.image ? (
                        <Image src={user.image} alt="Avatar" width={80} height={80} className="w-16 h-16 sm:w-20 sm:h-20 rounded-full border-2 border-white/10 shadow-lg shrink-0" />
                    ) : (
                        <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full border-2 border-white/10 bg-white/5 flex items-center justify-center text-2xl font-medium shadow-lg text-chrome-300 shrink-0">
                            {user.name?.charAt(0) || "?"}
                        </div>
                    )}
                    <div className="flex flex-col text-center sm:text-left min-w-0">
                        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white truncate">{user.name || "Unknown Player"}</h1>
                        <p className="text-chrome-400 mt-1 truncate">{user.email || "No email on record"}</p>
                    </div>
                </div>
            </div>

            {/* Profile Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">

                {/* Details Card */}
                <div className="bg-black/30 border border-white/5 rounded-lg p-6 flex flex-col gap-6">
                    <h2 className="text-sm font-semibold text-chrome-500 uppercase tracking-wider border-b border-white/5 pb-3">Identity</h2>

                    <div className="flex flex-col gap-1.5">
                        <span className="text-xs text-chrome-500">Discord ID</span>
                        <span className="font-mono text-chrome-200 break-all">{user.discordId || "Not Linked"}</span>
                    </div>

                    <div className="flex flex-col gap-1.5">
                        <span className="text-xs text-chrome-500">Steam Hex</span>
                        <span className="font-mono text-chrome-200 break-all">{user.steamHex || "Not Linked"}</span>
                    </div>

                    <div className="flex flex-col gap-1.5">
                        <span className="text-xs text-chrome-500">System Role</span>
                        <div className="flex items-center mt-1">
                            {user.isAdmin ? (
                                <span className="px-3 py-1 bg-brand-gold/10 text-brand-gold text-sm font-semibold rounded border border-brand-gold/30 inline-block">Administrator</span>
                            ) : user.isModerator ? (
                                <span className="px-3 py-1 bg-blue-500/10 text-blue-400 text-sm font-semibold rounded border border-blue-500/30 inline-block">Moderator</span>
                            ) : (
                                <span className="px-3 py-1 bg-white/5 text-chrome-400 text-sm rounded border border-white/10 inline-block">Standard Player</span>
                            )}
                        </div>
                    </div>

                    <div className="flex flex-col gap-1.5">
                        <span className="text-xs text-chrome-500">Joined</span>
                        <span className="text-chrome-300">
                            {new Date(user.createdAt).toLocaleDateString(undefined, {
                                weekday: 'long',
                                year: 'numeric',
                                month: 'long',
                                day: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit'
                            })}
                        </span>
                    </div>
                </div>

                {/* Player Statistics & Queue Details */}
                <div className="bg-black/30 border border-white/5 rounded-lg p-6 lg:col-span-2 flex flex-col h-full min-h-75">
                    <h2 className="text-sm font-semibold text-chrome-500 uppercase tracking-wider border-b border-white/5 pb-3">Player Statistics & Queue Details</h2>

                    {/* Stats Grid */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-4">
                        <div className="bg-black/20 border border-white/5 rounded-lg p-4 flex flex-col gap-1">
                            <span className="text-xs text-chrome-500">Total Play Time</span>
                            <span className="text-xl font-bold text-white">{totalPlayTimeMs > 0 ? formatDuration(totalPlayTimeMs) : "—"}</span>
                        </div>
                        <div className="bg-black/20 border border-white/5 rounded-lg p-4 flex flex-col gap-1">
                            <span className="text-xs text-chrome-500">Total Sessions</span>
                            <span className="text-xl font-bold text-white">{totalSessions}</span>
                        </div>
                        <div className="bg-black/20 border border-white/5 rounded-lg p-4 flex flex-col gap-1">
                            <span className="text-xs text-chrome-500">First Played</span>
                            <span className="text-sm font-medium text-chrome-200">
                                {firstSession
                                    ? new Date(firstSession.connectedAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })
                                    : "Never"
                                }
                            </span>
                        </div>
                        <div className="bg-black/20 border border-white/5 rounded-lg p-4 flex flex-col gap-1">
                            <span className="text-xs text-chrome-500">Last Played</span>
                            <span className="text-sm font-medium text-chrome-200">
                                {lastSession
                                    ? new Date(lastSession.connectedAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })
                                    : "Never"
                                }
                            </span>
                            {isCurrentlyPlaying && (
                                <span className="flex items-center gap-1 text-xs text-green-400 mt-0.5">
                                    <span className="inline-block w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse" />
                                    Currently In-Game
                                </span>
                            )}
                        </div>
                    </div>

                    {/* Server Breakdown */}
                    {serverBreakdown.length > 0 && (
                        <div className="mt-5">
                            <h3 className="text-xs text-chrome-500 uppercase tracking-wider font-semibold mb-3">Play Time by Server</h3>
                            <div className="flex flex-col gap-2">
                                {serverBreakdown.map((srv) => {
                                    const pct = totalPlayTimeMs > 0 ? Math.round((srv.totalMs / totalPlayTimeMs) * 100) : 0
                                    return (
                                        <div key={srv.name} className="flex items-center gap-3">
                                            <span className="text-sm text-chrome-300 w-32 truncate shrink-0" title={srv.name}>{srv.name}</span>
                                            <div className="flex-1 h-2 bg-white/5 rounded-full overflow-hidden">
                                                <div
                                                    className="h-full bg-brand-gold/60 rounded-full transition-all"
                                                    style={{ width: `${pct}%` }}
                                                />
                                            </div>
                                            <span className="text-xs text-chrome-400 font-mono shrink-0 w-20 text-right">{formatDuration(srv.totalMs)}</span>
                                            <span className="text-xs text-chrome-600 font-mono shrink-0 w-12 text-right">{srv.sessions}×</span>
                                        </div>
                                    )
                                })}
                            </div>
                        </div>
                    )}

                    {/* Active Queue Entries */}
                    {activeQueueEntries.length > 0 && (
                        <div className="mt-5">
                            <h3 className="text-xs text-chrome-500 uppercase tracking-wider font-semibold mb-3">Active Queue Entries</h3>
                            <div className="flex flex-col gap-2">
                                {activeQueueEntries.map((qe) => (
                                    <div key={qe.id} className="flex items-center justify-between bg-black/20 border border-white/5 rounded-lg px-4 py-3">
                                        <div className="flex flex-col gap-0.5">
                                            <span className="text-sm font-medium text-white">{qe.server.name}</span>
                                            <span className="text-xs text-chrome-500">
                                                Queue: <span className="text-brand-gold">{qe.queueName}</span> · Priority: <span className="font-mono">{qe.priority}</span>
                                            </span>
                                        </div>
                                        <div className="flex flex-col items-end gap-0.5">
                                            <span className={`px-2 py-0.5 text-xs font-semibold rounded border ${
                                                qe.status === "connected"
                                                    ? "bg-green-500/10 text-green-400 border-green-500/30"
                                                    : qe.status === "accepted"
                                                        ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                                                        : qe.status === "offered"
                                                            ? "bg-yellow-500/10 text-yellow-400 border-yellow-500/30"
                                                            : "bg-blue-500/10 text-blue-400 border-blue-500/30"
                                            }`}>
                                                {qe.status.charAt(0).toUpperCase() + qe.status.slice(1)}
                                            </span>
                                            <span className="text-[10px] text-chrome-600">
                                                Joined {new Date(qe.joinedAt).toLocaleString()}
                                            </span>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Empty state */}
                    {totalSessions === 0 && activeQueueEntries.length === 0 && (
                        <div className="flex-1 flex items-center justify-center border-2 border-dashed border-white/5 mt-4 rounded-md">
                            <p className="text-chrome-600 text-sm italic">
                                {user.steamHex ? "No play sessions recorded yet." : "Steam account not linked — no play data available."}
                            </p>
                        </div>
                    )}
                </div>
            </div>

            {/* Moderation Section */}
            <UserBanSection
                userId={user.id}
                userName={user.name || "Unknown"}
                bans={bans.map(b => ({
                    ...b,
                    createdAt: b.createdAt.toISOString(),
                    expiresAt: b.expiresAt?.toISOString() ?? null,
                    liftedAt: b.liftedAt?.toISOString() ?? null,
                }))}
                flags={flags.map(f => ({
                    ...f,
                    metadata: f.metadata as Record<string, unknown> | null,
                    createdAt: f.createdAt.toISOString(),
                    resolvedAt: f.resolvedAt?.toISOString() ?? null,
                }))}
                connectionLogs={connectionLogs.map(l => ({
                    ...l,
                    createdAt: l.createdAt.toISOString(),
                }))}
                connectionLogTotal={connectionLogTotal}
            />

            {/* Dangerous Actions Area */}
            <div className="border border-brand-red/20 bg-brand-red/5 rounded-lg p-6 mt-4">
                <h2 className="text-sm font-semibold text-red-400 uppercase tracking-wider mb-4">Danger Zone</h2>
                <div className="grid md:grid-cols-2 gap-4">
                    {/* Render Client Component to handle Server Actions safely */}
                    <UserProfileActions
                        userId={user.id}
                        userName={user.name || "Unknown"}
                        isAdmin={user.isAdmin}
                        hasSteamHex={!!user.steamHex}
                        viewerIsAdmin={viewerIsAdmin}
                    />
                </div>
            </div>

        </div>
    )
}
