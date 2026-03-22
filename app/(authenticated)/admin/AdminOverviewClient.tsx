"use client"

import Image from "next/image"
import Link from "next/link"
import { FlaggedUsersSection } from "@/components/admin/FlaggedUsersSection"

/* ─── SVG Icons ─── */

function IconUsers({ className = "w-5 h-5" }: { className?: string }) {
    return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
    )
}

function IconLink({ className = "w-5 h-5" }: { className?: string }) {
    return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" /><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
        </svg>
    )
}

function IconBan({ className = "w-5 h-5" }: { className?: string }) {
    return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="10" /><path d="m4.93 4.93 14.14 14.14" />
        </svg>
    )
}

function IconFlag({ className = "w-5 h-5" }: { className?: string }) {
    return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" /><line x1="4" x2="4" y1="22" y2="15" />
        </svg>
    )
}

function IconServer({ className = "w-5 h-5" }: { className?: string }) {
    return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <rect width="20" height="8" x="2" y="2" rx="2" ry="2" /><rect width="20" height="8" x="2" y="14" rx="2" ry="2" /><line x1="6" x2="6.01" y1="6" y2="6" /><line x1="6" x2="6.01" y1="18" y2="18" />
        </svg>
    )
}

function IconQueue({ className = "w-5 h-5" }: { className?: string }) {
    return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <line x1="8" x2="21" y1="6" y2="6" /><line x1="8" x2="21" y1="12" y2="12" /><line x1="8" x2="21" y1="18" y2="18" /><line x1="3" x2="3.01" y1="6" y2="6" /><line x1="3" x2="3.01" y1="12" y2="12" /><line x1="3" x2="3.01" y1="18" y2="18" />
        </svg>
    )
}

function IconAudit({ className = "w-5 h-5" }: { className?: string }) {
    return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="16" x2="8" y1="13" y2="13" /><line x1="16" x2="8" y1="17" y2="17" /><polyline points="10 9 9 9 8 9" />
        </svg>
    )
}

function IconUnlock({ className = "w-5 h-5" }: { className?: string }) {
    return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <rect width="18" height="11" x="3" y="11" rx="2" ry="2" /><path d="M7 11V7a5 5 0 0 1 9.9-1" />
        </svg>
    )
}

function IconTrash({ className = "w-5 h-5" }: { className?: string }) {
    return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
        </svg>
    )
}

function IconSettings({ className = "w-5 h-5" }: { className?: string }) {
    return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
    )
}

function IconMegaphone({ className = "w-5 h-5" }: { className?: string }) {
    return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="m3 11 18-5v12L3 13v-2z" /><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6" />
        </svg>
    )
}

function IconEdit({ className = "w-5 h-5" }: { className?: string }) {
    return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" /><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
        </svg>
    )
}

function IconCheck({ className = "w-5 h-5" }: { className?: string }) {
    return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="20 6 9 17 4 12" />
        </svg>
    )
}

function IconCrown({ className = "w-5 h-5" }: { className?: string }) {
    return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="m2 4 3 12h14l3-12-6 7-4-7-4 7-6-7z" /><path d="M3 20h18" />
        </svg>
    )
}

function IconX({ className = "w-5 h-5" }: { className?: string }) {
    return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <line x1="18" x2="6" y1="6" y2="18" /><line x1="6" x2="18" y1="6" y2="18" />
        </svg>
    )
}

/* ─── Types ─── */

type OverviewData = {
    users: { total: number; newToday: number; newThisWeek: number; withSteam: number }
    bans: { total: number; active: number; permanent: number; thisWeek: number }
    flags: { total: number; unresolved: number; critical: number }
    servers: { total: number; online: number }
    queue: { active: number }
    audit: { thisWeek: number }
    recentAuditLogs: {
        id: string
        action: string
        category: string
        description: string
        createdAt: string
        actor: { id: string; name: string | null; image: string | null } | null
    }[]
    recentBans: {
        id: string
        userId: string
        reason: string | null
        active: boolean
        createdAt: string
        expiresAt: string | null
        user: { id: string; name: string | null; image: string | null; discordId: string | null; steamHex: string | null }
        issuedBy: { name: string | null } | null
    }[]
    recentFlags: {
        id: string
        type: string
        severity: string
        message: string
        metadata: Record<string, unknown> | null
        createdAt: string
        user: { id: string; name: string | null; image: string | null; discordId: string | null; steamHex: string | null }
    }[]
}

/* ─── Helpers ─── */

const actionIconMap: Record<string, React.ReactNode> = {
    "ban.issue": <IconBan className="w-4 h-4" />,
    "ban.lift": <IconUnlock className="w-4 h-4" />,
    "user.toggle_admin": <IconCrown className="w-4 h-4" />,
    "user.delete": <IconTrash className="w-4 h-4" />,
    "server.create": <IconServer className="w-4 h-4" />,
    "server.update": <IconSettings className="w-4 h-4" />,
    "server.delete": <IconX className="w-4 h-4" />,
    "announcement.create": <IconMegaphone className="w-4 h-4" />,
    "announcement.update": <IconEdit className="w-4 h-4" />,
    "announcement.delete": <IconTrash className="w-4 h-4" />,
    "queue.create": <IconQueue className="w-4 h-4" />,
    "queue.update": <IconQueue className="w-4 h-4" />,
    "queue.delete": <IconQueue className="w-4 h-4" />,
    "flag.resolve": <IconCheck className="w-4 h-4" />,
}

function timeAgo(iso: string): string {
    const seconds = Math.floor((Date.now() - new Date(iso).getTime()) / 1000)
    if (seconds < 60) return "just now"
    const minutes = Math.floor(seconds / 60)
    if (minutes < 60) return `${minutes}m ago`
    const hours = Math.floor(minutes / 60)
    if (hours < 24) return `${hours}h ago`
    const days = Math.floor(hours / 24)
    return `${days}d ago`
}

/* ─── Stat Card ─── */

function StatCard({
    label,
    value,
    subLabel,
    subValue,
    accent = "white",
    icon,
    href,
}: {
    label: string
    value: number | string
    subLabel?: string
    subValue?: number | string
    accent?: "white" | "gold" | "red" | "green" | "blue" | "yellow"
    icon: React.ReactNode
    href?: string
}) {
    const accentColors = {
        white: "border-white/10 text-white",
        gold: "border-brand-gold/30 text-brand-gold",
        red: "border-red-500/30 text-red-400",
        green: "border-green-500/30 text-green-400",
        blue: "border-blue-500/30 text-blue-400",
        yellow: "border-yellow-500/30 text-yellow-400",
    }

    const content = (
        <div className={`group relative bg-black/30 border ${accentColors[accent].split(" ")[0]} rounded-xl p-5 transition-all hover:bg-black/40 hover:border-opacity-60`}>
            <div className="flex items-start justify-between mb-3">
                <span className="text-lg">{icon}</span>
                {href && (
                    <span className="text-chrome-500 text-xs group-hover:text-chrome-300 transition-colors">
                        View →
                    </span>
                )}
            </div>
            <div className={`text-3xl font-bold tracking-tight ${accentColors[accent].split(" ")[1]}`}>
                {value}
            </div>
            <div className="text-sm text-chrome-500 mt-1">{label}</div>
            {subLabel && (
                <div className="flex items-center gap-1.5 mt-3 pt-3 border-t border-white/5">
                    <span className="text-xs text-chrome-400">{subLabel}</span>
                    <span className="text-xs font-semibold text-chrome-300">{subValue}</span>
                </div>
            )}
        </div>
    )

    if (href) {
        return <Link href={href}>{content}</Link>
    }
    return content
}

/* ─── Main Component ─── */

export function AdminOverviewClient({ data }: { data: OverviewData }) {
    return (
        <div className="space-y-8">
            {/* ── Stats Grid ── */}
            <div className="grid gap-4 grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                <StatCard
                    icon={<IconUsers className="w-6 h-6" />}
                    label="Total Users"
                    value={data.users.total}
                    subLabel="New today"
                    subValue={data.users.newToday}
                    accent="blue"
                    href="/admin/users"
                />
                <StatCard
                    icon={<IconLink className="w-6 h-6" />}
                    label="Steam Linked"
                    value={data.users.withSteam}
                    subLabel="Of total"
                    subValue={`${data.users.total > 0 ? Math.round((data.users.withSteam / data.users.total) * 100) : 0}%`}
                    accent="white"
                />
                <StatCard
                    icon={<IconBan className="w-6 h-6" />}
                    label="Active Bans"
                    value={data.bans.active}
                    subLabel="Permanent"
                    subValue={data.bans.permanent}
                    accent="red"
                    href="/admin/bans"
                />
                <StatCard
                    icon={<IconFlag className="w-6 h-6" />}
                    label="Unresolved Flags"
                    value={data.flags.unresolved}
                    subLabel="Critical"
                    subValue={data.flags.critical}
                    accent={data.flags.critical > 0 ? "yellow" : "white"}
                />
                <StatCard
                    icon={<IconServer className="w-6 h-6" />}
                    label="Servers"
                    value={`${data.servers.online}/${data.servers.total}`}
                    subLabel="Online"
                    subValue={data.servers.online}
                    accent="green"
                    href="/admin/servers"
                />
                <StatCard
                    icon={<IconQueue className="w-6 h-6" />}
                    label="In Queue"
                    value={data.queue.active}
                    accent="gold"
                />
                <StatCard
                    icon={<IconBan className="w-6 h-6" />}
                    label="Bans This Week"
                    value={data.bans.thisWeek}
                    subLabel="All time"
                    subValue={data.bans.total}
                    accent="red"
                />
                <StatCard
                    icon={<IconAudit className="w-6 h-6" />}
                    label="Audit Actions"
                    value={data.audit.thisWeek}
                    subLabel="Past 7 days"
                    subValue=""
                    accent="white"
                    href="/admin/audit"
                />
            </div>

            {/* ── Flagged Users ── */}
            {data.recentFlags.length > 0 && (
                <FlaggedUsersSection flags={data.recentFlags} />
            )}

            {/* ── Two‑column: Recent Bans + Activity Feed ── */}
            <div className="grid gap-6 lg:grid-cols-2">
                {/* Recent Active Bans */}
                <div className="bg-black/30 border border-white/10 rounded-xl overflow-hidden">
                    <div className="flex items-center justify-between p-4 border-b border-white/5">
                        <div className="flex items-center gap-2">
                            <span className="text-red-400"><IconBan className="w-4 h-4" /></span>
                            <h2 className="text-sm font-semibold text-white uppercase tracking-wider">
                                Recent Bans
                            </h2>
                            {data.bans.active > 0 && (
                                <span className="px-2 py-0.5 text-xs font-bold rounded-full bg-red-500/20 text-red-400 border border-red-500/30">
                                    {data.bans.active}
                                </span>
                            )}
                        </div>
                        <Link
                            href="/admin/bans"
                            className="text-xs text-chrome-500 hover:text-chrome-300 transition-colors"
                        >
                            View all →
                        </Link>
                    </div>

                    {data.recentBans.length === 0 ? (
                        <div className="p-8 text-center text-chrome-500 text-sm">
                            No active bans
                        </div>
                    ) : (
                        <div className="divide-y divide-white/5">
                            {data.recentBans.map((ban) => (
                                <div key={ban.id} className="p-4 hover:bg-white/2 transition-colors">
                                    <div className="flex items-center gap-3">
                                        <Link href={`/admin/users/${ban.user.id}`} className="shrink-0">
                                            {ban.user.image ? (
                                                <Image
                                                    src={ban.user.image}
                                                    alt=""
                                                    width={32}
                                                    height={32}
                                                    className="w-8 h-8 rounded-full border border-white/10"
                                                />
                                            ) : (
                                                <div className="w-8 h-8 rounded-full bg-white/5 border border-white/10 flex items-center justify-center text-xs text-chrome-400">
                                                    {ban.user.name?.charAt(0) || "?"}
                                                </div>
                                            )}
                                        </Link>
                                        <div className="flex-1 min-w-0">
                                            <div className="flex items-center gap-2">
                                                <Link
                                                    href={`/admin/users/${ban.user.id}`}
                                                    className="text-sm font-medium text-white hover:text-brand-gold transition-colors truncate"
                                                >
                                                    {ban.user.name || "Unknown"}
                                                </Link>
                                                {!ban.expiresAt && (
                                                    <span className="px-1.5 py-0.5 text-[10px] font-bold uppercase rounded bg-red-500/20 text-red-400 border border-red-500/30">
                                                        Permanent
                                                    </span>
                                                )}
                                            </div>
                                            <p className="text-xs text-chrome-500 truncate mt-0.5">
                                                {ban.reason || "No reason provided"}
                                            </p>
                                        </div>
                                        <div className="text-right shrink-0">
                                            <div className="text-xs text-chrome-500">{timeAgo(ban.createdAt)}</div>
                                            <div className="text-[10px] text-chrome-600 mt-0.5">
                                                by {ban.issuedBy?.name || "System"}
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                {/* Recent Activity */}
                <div className="bg-black/30 border border-white/10 rounded-xl overflow-hidden">
                    <div className="flex items-center justify-between p-4 border-b border-white/5">
                        <div className="flex items-center gap-2">
                            <span className="text-chrome-300"><IconAudit className="w-4 h-4" /></span>
                            <h2 className="text-sm font-semibold text-white uppercase tracking-wider">
                                Recent Activity
                            </h2>
                        </div>
                        <Link
                            href="/admin/audit"
                            className="text-xs text-chrome-500 hover:text-chrome-300 transition-colors"
                        >
                            View all →
                        </Link>
                    </div>

                    {data.recentAuditLogs.length === 0 ? (
                        <div className="p-8 text-center text-chrome-500 text-sm">
                            No recent activity
                        </div>
                    ) : (
                        <div className="divide-y divide-white/5">
                            {data.recentAuditLogs.map((log) => (
                                <div key={log.id} className="p-4 hover:bg-white/2 transition-colors">
                                    <div className="flex items-start gap-3">
                                        <div className="w-8 h-8 rounded-full bg-white/5 border border-white/10 flex items-center justify-center text-chrome-400 shrink-0">
                                            {actionIconMap[log.action] || <IconEdit className="w-4 h-4" />}
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <p className="text-sm text-chrome-300 leading-relaxed line-clamp-2">
                                                {log.description}
                                            </p>
                                            <div className="flex items-center gap-2 mt-1.5">
                                                <span className="px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider rounded bg-white/5 text-chrome-500 border border-white/5">
                                                    {log.action.replace(".", " · ")}
                                                </span>
                                                <span className="text-[10px] text-chrome-600">
                                                    {log.actor?.name || "System"} · {timeAgo(log.createdAt)}
                                                </span>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>

            {/* ── Quick Stats Summary ── */}
            <div className="bg-black/20 border border-white/5 rounded-xl p-5">
                <h3 className="text-xs font-semibold text-chrome-500 uppercase tracking-wider mb-4">
                    7-Day Summary
                </h3>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    <div>
                        <div className="text-2xl font-bold text-white">{data.users.newThisWeek}</div>
                        <div className="text-xs text-chrome-500 mt-0.5">New registrations</div>
                    </div>
                    <div>
                        <div className="text-2xl font-bold text-red-400">{data.bans.thisWeek}</div>
                        <div className="text-xs text-chrome-500 mt-0.5">Bans issued</div>
                    </div>
                    <div>
                        <div className="text-2xl font-bold text-yellow-400">{data.flags.unresolved}</div>
                        <div className="text-xs text-chrome-500 mt-0.5">Flags pending review</div>
                    </div>
                    <div>
                        <div className="text-2xl font-bold text-chrome-300">{data.audit.thisWeek}</div>
                        <div className="text-xs text-chrome-500 mt-0.5">Admin actions</div>
                    </div>
                </div>
            </div>
        </div>
    )
}
