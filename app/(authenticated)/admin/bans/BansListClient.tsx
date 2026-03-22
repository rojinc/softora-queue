"use client"

import { useState, useTransition } from "react"
import Image from "next/image"
import Link from "next/link"
import { getBans, liftBan } from "./actions"

type Ban = {
    id: string
    userId: string
    reason: string | null
    active: boolean
    createdAt: string
    expiresAt: string | null
    liftedAt: string | null
    user: { id: string; name: string | null; image: string | null; discordId: string | null; steamHex: string | null }
    issuedBy: { name: string | null } | null
    liftedBy: { name: string | null } | null
}

type Filter = "active" | "expired" | "all"

export function BansListClient({
    initialBans,
    initialTotal,
    pageSize,
}: {
    initialBans: Ban[]
    initialTotal: number
    pageSize: number
}) {
    const [bans, setBans] = useState(initialBans)
    const [total, setTotal] = useState(initialTotal)
    const [page, setPage] = useState(1)
    const [filter, setFilter] = useState<Filter>("active")
    const [isPending, startTransition] = useTransition()
    const [liftingId, setLiftingId] = useState<string | null>(null)

    const totalPages = Math.ceil(total / pageSize)

    function loadPage(newPage: number, newFilter?: Filter) {
        const f = newFilter ?? filter
        startTransition(async () => {
            const res = await getBans(newPage, pageSize, f)
            setBans(res.bans.map((b: Record<string, unknown>) => ({
                ...b,
                createdAt: (b.createdAt as Date).toISOString?.() ?? b.createdAt,
                expiresAt: b.expiresAt ? ((b.expiresAt as Date).toISOString?.() ?? b.expiresAt) : null,
                liftedAt: b.liftedAt ? ((b.liftedAt as Date).toISOString?.() ?? b.liftedAt) : null,
            })) as Ban[])
            setTotal(res.total)
            setPage(newPage)
            if (newFilter) setFilter(newFilter)
        })
    }

    function handleLift(banId: string) {
        setLiftingId(banId)
        startTransition(async () => {
            await liftBan(banId)
            loadPage(page)
            setLiftingId(null)
        })
    }

    function formatDuration(createdAt: string, expiresAt: string | null) {
        if (!expiresAt) return "Permanent"
        const ms = new Date(expiresAt).getTime() - new Date(createdAt).getTime()
        const hours = ms / (1000 * 60 * 60)
        if (hours < 1) return `${Math.round(ms / (1000 * 60))}m`
        if (hours < 24) return `${Math.round(hours)}h`
        return `${Math.round(hours / 24)}d`
    }

    function getStatus(ban: Ban) {
        if (!ban.active || ban.liftedAt) return "lifted"
        if (ban.expiresAt && new Date(ban.expiresAt) <= new Date()) return "expired"
        return "active"
    }

    const filterButtons: { label: string; value: Filter }[] = [
        { label: "Active", value: "active" },
        { label: "Expired / Lifted", value: "expired" },
        { label: "All", value: "all" },
    ]

    return (
        <div>
            {/* Filter tabs */}
            <div className="flex items-center gap-1 p-3 border-b border-white/5">
                {filterButtons.map(f => (
                    <button
                        key={f.value}
                        onClick={() => loadPage(1, f.value)}
                        className={`px-3 py-1.5 rounded text-sm font-medium transition-colors ${
                            filter === f.value
                                ? "bg-brand-gold/10 text-brand-gold border border-brand-gold/30"
                                : "text-chrome-400 hover:text-white hover:bg-white/5"
                        }`}
                    >
                        {f.label}
                    </button>
                ))}
                <span className="ml-auto text-xs text-chrome-500">{total} result{total !== 1 ? "s" : ""}</span>
            </div>

            {/* Table */}
            <div className="overflow-x-auto">
                <table className="w-full text-sm">
                    <thead>
                        <tr className="border-b border-white/5 text-chrome-500 text-xs uppercase tracking-wider">
                            <th className="text-left p-3 font-semibold">User</th>
                            <th className="text-left p-3 font-semibold">Reason</th>
                            <th className="text-left p-3 font-semibold">Duration</th>
                            <th className="text-left p-3 font-semibold">Issued By</th>
                            <th className="text-left p-3 font-semibold">Date</th>
                            <th className="text-left p-3 font-semibold">Status</th>
                            <th className="text-right p-3 font-semibold">Actions</th>
                        </tr>
                    </thead>
                    <tbody className={isPending ? "opacity-50 pointer-events-none" : ""}>
                        {bans.length === 0 ? (
                            <tr>
                                <td colSpan={7} className="text-center p-8 text-chrome-500 italic">
                                    No bans found for this filter.
                                </td>
                            </tr>
                        ) : (
                            bans.map(ban => {
                                const status = getStatus(ban)
                                return (
                                    <tr key={ban.id} className="border-b border-white/5 hover:bg-white/2 transition-colors">
                                        {/* User */}
                                        <td className="p-3">
                                            <Link href={`/admin/users/${ban.user.id}`} className="flex items-center gap-2 hover:opacity-80 transition-opacity">
                                                {ban.user.image ? (
                                                    <Image src={ban.user.image} alt="" width={28} height={28} className="w-7 h-7 rounded-full border border-white/10" />
                                                ) : (
                                                    <div className="w-7 h-7 rounded-full bg-white/5 border border-white/10 flex items-center justify-center text-xs text-chrome-400">
                                                        {ban.user.name?.charAt(0) || "?"}
                                                    </div>
                                                )}
                                                <span className="text-white font-medium truncate max-w-32">{ban.user.name || "Unknown"}</span>
                                            </Link>
                                        </td>
                                        {/* Reason */}
                                        <td className="p-3 text-chrome-300 max-w-48 truncate">{ban.reason || "—"}</td>
                                        {/* Duration */}
                                        <td className="p-3">
                                            <span className={`text-xs font-mono px-2 py-0.5 rounded ${
                                                ban.expiresAt ? "bg-yellow-500/10 text-yellow-400" : "bg-red-500/10 text-red-400"
                                            }`}>
                                                {formatDuration(ban.createdAt, ban.expiresAt)}
                                            </span>
                                        </td>
                                        {/* Issued By */}
                                        <td className="p-3 text-chrome-400">{ban.issuedBy?.name || "System"}</td>
                                        {/* Date */}
                                        <td className="p-3 text-chrome-400 whitespace-nowrap">
                                            {new Date(ban.createdAt).toLocaleDateString(undefined, {
                                                month: "short",
                                                day: "numeric",
                                                year: "numeric",
                                            })}
                                        </td>
                                        {/* Status */}
                                        <td className="p-3">
                                            {status === "active" ? (
                                                <span className="px-2 py-0.5 text-xs font-semibold rounded bg-red-500/10 text-red-400 border border-red-500/20">Active</span>
                                            ) : status === "expired" ? (
                                                <span className="px-2 py-0.5 text-xs font-semibold rounded bg-chrome-500/10 text-chrome-400 border border-white/10">Expired</span>
                                            ) : (
                                                <span className="px-2 py-0.5 text-xs font-semibold rounded bg-green-500/10 text-green-400 border border-green-500/20">Lifted</span>
                                            )}
                                        </td>
                                        {/* Actions */}
                                        <td className="p-3 text-right">
                                            {status === "active" && (
                                                <button
                                                    onClick={() => handleLift(ban.id)}
                                                    disabled={liftingId === ban.id}
                                                    className="px-2.5 py-1 text-xs font-medium rounded bg-green-500/10 text-green-400 border border-green-500/20 hover:bg-green-500/20 transition-colors disabled:opacity-50"
                                                >
                                                    {liftingId === ban.id ? "Lifting…" : "Lift Ban"}
                                                </button>
                                            )}
                                            {ban.liftedBy?.name && status === "lifted" && (
                                                <span className="text-xs text-chrome-500">by {ban.liftedBy.name}</span>
                                            )}
                                        </td>
                                    </tr>
                                )
                            })
                        )}
                    </tbody>
                </table>
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
                <div className="flex items-center justify-between p-3 border-t border-white/5">
                    <button
                        onClick={() => loadPage(page - 1)}
                        disabled={page <= 1 || isPending}
                        className="px-3 py-1.5 rounded text-sm text-chrome-400 hover:text-white hover:bg-white/5 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                    >
                        ← Previous
                    </button>
                    <span className="text-xs text-chrome-500">
                        Page {page} of {totalPages}
                    </span>
                    <button
                        onClick={() => loadPage(page + 1)}
                        disabled={page >= totalPages || isPending}
                        className="px-3 py-1.5 rounded text-sm text-chrome-400 hover:text-white hover:bg-white/5 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                    >
                        Next →
                    </button>
                </div>
            )}
        </div>
    )
}
