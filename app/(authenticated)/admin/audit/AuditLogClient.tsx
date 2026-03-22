"use client"

import { useState, useTransition, useCallback, useEffect, useRef } from "react"
import Image from "next/image"
import Link from "next/link"
import { getAuditLogs, type AuditLogFilter, type AuditLogSort } from "./actions"

// ─── Types ───────────────────────────────────────────────

interface AuditLog {
    id: string
    actorId: string | null
    targetId: string | null
    targetType: string | null
    action: string
    category: string
    description: string
    metadata: Record<string, unknown> | null
    ipAddress: string | null
    userAgent: string | null
    createdAt: string
    actor: { id: string; name: string | null; image: string | null } | null
}

// ─── Constants ───────────────────────────────────────────

const categoryConfig: Record<string, { label: string; color: string; bg: string; border: string }> = {
    moderation: { label: "Moderation", color: "text-red-400", bg: "bg-red-500/10", border: "border-red-500/20" },
    user_management: { label: "Users", color: "text-blue-400", bg: "bg-blue-500/10", border: "border-blue-500/20" },
    server_management: { label: "Servers", color: "text-emerald-400", bg: "bg-emerald-500/10", border: "border-emerald-500/20" },
    content: { label: "Content", color: "text-purple-400", bg: "bg-purple-500/10", border: "border-purple-500/20" },
    system: { label: "System", color: "text-chrome-400", bg: "bg-white/5", border: "border-white/10" },
}

const actionIcons: Record<string, string> = {
    "ban.issue": "🔨",
    "ban.lift": "🔓",
    "flag.resolve": "🏁",
    "user.toggle_admin": "👑",
    "user.delete": "🗑️",
    "user.unlink_steam": "🔗",
    "server.create": "➕",
    "server.update": "⚙️",
    "server.delete": "🗑️",
    "server.regenerate_key": "🔑",
    "server.status_change": "📡",
    "queue.create": "📋",
    "queue.delete": "📋",
    "queue.update_slots": "📋",
    "queue.reorder": "↕️",
    "announcement.create": "📢",
    "announcement.update": "📝",
    "announcement.delete": "🗑️",
    "announcement.toggle": "🔔",
}

const categoryFilterOptions = [
    { value: "all", label: "All Categories" },
    { value: "moderation", label: "Moderation" },
    { value: "user_management", label: "User Management" },
    { value: "server_management", label: "Server Management" },
    { value: "content", label: "Content" },
    { value: "system", label: "System" },
]

// ─── Component ───────────────────────────────────────────

export function AuditLogClient({
    initialLogs,
    initialTotal,
    pageSize,
}: {
    initialLogs: AuditLog[]
    initialTotal: number
    pageSize: number
}) {
    const [logs, setLogs] = useState(initialLogs)
    const [total, setTotal] = useState(initialTotal)
    const [page, setPage] = useState(1)
    const [isPending, startTransition] = useTransition()
    const [expandedId, setExpandedId] = useState<string | null>(null)

    // Filters
    const [search, setSearch] = useState("")
    const [debouncedSearch, setDebouncedSearch] = useState("")
    const [category, setCategory] = useState("all")
    const [dateFrom, setDateFrom] = useState("")
    const [dateTo, setDateTo] = useState("")
    const [showFilters, setShowFilters] = useState(false)

    // Sort
    const [sortField, setSortField] = useState<"createdAt" | "action" | "category">("createdAt")
    const [sortDir, setSortDir] = useState<"asc" | "desc">("desc")

    const initialRenderRef = useRef(true)

    const totalPages = Math.ceil(total / pageSize)

    // Debounce search
    useEffect(() => {
        const timer = setTimeout(() => {
            setDebouncedSearch(search.trim())
            setPage(1)
        }, 400)
        return () => clearTimeout(timer)
    }, [search])

    const fetchLogs = useCallback(() => {
        startTransition(async () => {
            const filters: AuditLogFilter = {}
            if (category !== "all") filters.category = category
            if (debouncedSearch) filters.search = debouncedSearch
            if (dateFrom) filters.dateFrom = dateFrom
            if (dateTo) filters.dateTo = dateTo

            const sort: AuditLogSort = { field: sortField, direction: sortDir }

            const res = await getAuditLogs(page, pageSize, filters, sort)
            setLogs(res.logs as AuditLog[])
            setTotal(res.total)
        })
    }, [page, pageSize, category, debouncedSearch, dateFrom, dateTo, sortField, sortDir])

    useEffect(() => {
        if (initialRenderRef.current) {
            initialRenderRef.current = false
            return
        }
        fetchLogs()
    }, [fetchLogs])

    function handleSort(field: "createdAt" | "action" | "category") {
        if (sortField === field) {
            setSortDir(d => d === "desc" ? "asc" : "desc")
        } else {
            setSortField(field)
            setSortDir("desc")
        }
        setPage(1)
    }

    function resetFilters() {
        setSearch("")
        setDebouncedSearch("")
        setCategory("all")
        setDateFrom("")
        setDateTo("")
        setPage(1)
    }

    const hasActiveFilters = category !== "all" || debouncedSearch || dateFrom || dateTo

    function renderSortIcon(field: string) {
        if (sortField !== field) return <span className="text-chrome-600 ml-1">↕</span>
        return <span className="text-brand-gold ml-1">{sortDir === "desc" ? "↓" : "↑"}</span>
    }

    function formatTimestamp(iso: string) {
        const d = new Date(iso)
        return d.toLocaleDateString(undefined, {
            month: "short",
            day: "numeric",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
        })
    }

    function truncateUA(ua: string | null) {
        if (!ua) return "—"
        // Extract browser name from user agent
        const match = ua.match(/(Chrome|Firefox|Safari|Edge|Opera|MSIE|Trident)[/\s](\d+)/i)
        if (match) return `${match[1]} ${match[2]}`
        if (ua.length > 40) return ua.slice(0, 40) + "…"
        return ua
    }

    return (
        <div className="bg-black/30 border border-brand-gold/20 rounded-lg overflow-hidden">
            {/* ─── Toolbar ─── */}
            <div className="p-4 border-b border-white/5 bg-black/20">
                <div className="flex flex-col sm:flex-row gap-3">
                    {/* Search */}
                    <div className="relative flex-1">
                        <input
                            type="text"
                            placeholder="Search descriptions, actions, IPs, metadata…"
                            value={search}
                            onChange={e => setSearch(e.target.value)}
                            className="w-full bg-white/5 border border-white/10 rounded px-3 py-2 pl-9 text-sm text-chrome-200 focus:outline-none focus:border-brand-gold/50 placeholder:text-chrome-600 transition-colors"
                        />
                        <svg className="absolute left-3 top-2.5 w-4 h-4 text-chrome-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                        </svg>
                    </div>

                    {/* Category filter */}
                    <select
                        value={category}
                        onChange={e => { setCategory(e.target.value); setPage(1) }}
                        className="bg-white/5 border border-white/10 rounded px-3 py-2 text-sm text-chrome-200 focus:outline-none focus:border-brand-gold/50 transition-colors"
                    >
                        {categoryFilterOptions.map(o => (
                            <option key={o.value} value={o.value} className="bg-neutral-900">{o.label}</option>
                        ))}
                    </select>

                    {/* Toggle advanced filters */}
                    <button
                        onClick={() => setShowFilters(!showFilters)}
                        className={`px-3 py-2 text-sm rounded border transition-colors ${
                            showFilters || hasActiveFilters
                                ? "bg-brand-gold/10 text-brand-gold border-brand-gold/30"
                                : "bg-white/5 text-chrome-400 border-white/10 hover:bg-white/10"
                        }`}
                    >
                        Filters {hasActiveFilters ? "●" : ""}
                    </button>
                </div>

                {/* ─── Advanced Filters ─── */}
                {showFilters && (
                    <div className="mt-3 pt-3 border-t border-white/5 flex flex-wrap gap-3 items-end">
                        <div className="flex flex-col gap-1">
                            <label className="text-[10px] text-chrome-500 uppercase tracking-wider font-semibold">From</label>
                            <input
                                type="date"
                                value={dateFrom}
                                onChange={e => { setDateFrom(e.target.value); setPage(1) }}
                                className="bg-white/5 border border-white/10 rounded px-2.5 py-1.5 text-sm text-chrome-200 focus:outline-none focus:border-brand-gold/50"
                            />
                        </div>
                        <div className="flex flex-col gap-1">
                            <label className="text-[10px] text-chrome-500 uppercase tracking-wider font-semibold">To</label>
                            <input
                                type="date"
                                value={dateTo}
                                onChange={e => { setDateTo(e.target.value); setPage(1) }}
                                className="bg-white/5 border border-white/10 rounded px-2.5 py-1.5 text-sm text-chrome-200 focus:outline-none focus:border-brand-gold/50"
                            />
                        </div>
                        {hasActiveFilters && (
                            <button
                                onClick={resetFilters}
                                className="px-3 py-1.5 text-xs font-medium rounded bg-white/5 text-chrome-400 border border-white/10 hover:bg-white/10 transition-colors"
                            >
                                Clear All
                            </button>
                        )}
                        <span className="ml-auto text-xs text-chrome-500">{total} result{total !== 1 ? "s" : ""}</span>
                    </div>
                )}
            </div>

            {/* ─── Table ─── */}
            <div className="overflow-x-auto">
                <table className="w-full text-sm">
                    <thead>
                        <tr className="border-b border-white/5 text-chrome-500 text-xs uppercase tracking-wider">
                            <th className="text-left p-3 font-semibold w-10"></th>
                            <th
                                className="text-left p-3 font-semibold cursor-pointer hover:text-chrome-300 transition-colors select-none"
                                onClick={() => handleSort("action")}
                            >
                                Action{renderSortIcon("action")}
                            </th>
                            <th className="text-left p-3 font-semibold">Description</th>
                            <th className="text-left p-3 font-semibold hidden lg:table-cell">Actor</th>
                            <th className="text-left p-3 font-semibold hidden xl:table-cell">IP</th>
                            <th
                                className="text-left p-3 font-semibold cursor-pointer hover:text-chrome-300 transition-colors select-none hidden sm:table-cell"
                                onClick={() => handleSort("createdAt")}
                            >
                                Time{renderSortIcon("createdAt")}
                            </th>
                            <th
                                className="text-left p-3 font-semibold cursor-pointer hover:text-chrome-300 transition-colors select-none hidden md:table-cell"
                                onClick={() => handleSort("category")}
                            >
                                Category{renderSortIcon("category")}
                            </th>
                            <th className="text-right p-3 font-semibold w-16">Detail</th>
                        </tr>
                    </thead>
                    <tbody className={isPending ? "opacity-50 pointer-events-none" : ""}>
                        {logs.length === 0 ? (
                            <tr>
                                <td colSpan={8} className="text-center p-12 text-chrome-500 italic">
                                    No audit logs found matching your filters.
                                </td>
                            </tr>
                        ) : (
                            logs.map(log => {
                                const cat = categoryConfig[log.category] || categoryConfig.system
                                const isExpanded = expandedId === log.id

                                return (
                                    <tr key={log.id} className="group">
                                        {/* Main row */}
                                        <td className="p-3 text-center border-b border-white/5">
                                            <span className="text-base" title={log.action}>
                                                {actionIcons[log.action] || "📝"}
                                            </span>
                                        </td>
                                        <td className="p-3 border-b border-white/5">
                                            <span className="font-mono text-xs text-chrome-300 bg-white/5 px-1.5 py-0.5 rounded">
                                                {log.action}
                                            </span>
                                        </td>
                                        <td className="p-3 border-b border-white/5">
                                            <span className="text-chrome-200 text-sm leading-relaxed">
                                                {log.description}
                                            </span>
                                        </td>
                                        <td className="p-3 border-b border-white/5 hidden lg:table-cell">
                                            {log.actor ? (
                                                <Link
                                                    href={`/admin/users/${log.actor.id}`}
                                                    className="flex items-center gap-2 hover:opacity-80 transition-opacity"
                                                >
                                                    {log.actor.image ? (
                                                        <Image
                                                            src={log.actor.image}
                                                            alt=""
                                                            width={24}
                                                            height={24}
                                                            className="w-6 h-6 rounded-full border border-white/10"
                                                        />
                                                    ) : (
                                                        <div className="w-6 h-6 rounded-full bg-white/5 border border-white/10 flex items-center justify-center text-[10px] text-chrome-400">
                                                            {log.actor.name?.charAt(0) || "?"}
                                                        </div>
                                                    )}
                                                    <span className="text-chrome-300 text-xs truncate max-w-24">
                                                        {log.actor.name || "Unknown"}
                                                    </span>
                                                </Link>
                                            ) : (
                                                <span className="text-chrome-500 text-xs italic">System</span>
                                            )}
                                        </td>
                                        <td className="p-3 border-b border-white/5 hidden xl:table-cell">
                                            <span className="font-mono text-xs text-chrome-500">
                                                {log.ipAddress || "—"}
                                            </span>
                                        </td>
                                        <td className="p-3 border-b border-white/5 hidden sm:table-cell whitespace-nowrap">
                                            <span className="text-xs text-chrome-400">
                                                {formatTimestamp(log.createdAt)}
                                            </span>
                                        </td>
                                        <td className="p-3 border-b border-white/5 hidden md:table-cell">
                                            <span className={`px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded ${cat.bg} ${cat.color} ${cat.border} border`}>
                                                {cat.label}
                                            </span>
                                        </td>
                                        <td className="p-3 border-b border-white/5 text-right">
                                            <button
                                                onClick={() => setExpandedId(isExpanded ? null : log.id)}
                                                className="px-2 py-1 text-xs text-chrome-400 hover:text-white hover:bg-white/5 rounded transition-colors"
                                            >
                                                {isExpanded ? "▾" : "▸"}
                                            </button>
                                        </td>

                                        {/* Expanded detail row */}
                                        {isExpanded && (
                                            <td colSpan={8} className="p-0 border-b border-white/5">
                                                <div className="bg-black/40 p-4 border-t border-white/5">
                                                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
                                                        {/* Actor details */}
                                                        <div className="flex flex-col gap-1">
                                                            <span className="text-chrome-500 uppercase tracking-wider font-semibold text-[10px]">Actor</span>
                                                            {log.actor ? (
                                                                <Link
                                                                    href={`/admin/users/${log.actor.id}`}
                                                                    className="text-brand-gold hover:underline"
                                                                >
                                                                    {log.actor.name || log.actorId}
                                                                </Link>
                                                            ) : (
                                                                <span className="text-chrome-400">System</span>
                                                            )}
                                                            <span className="text-chrome-600 font-mono text-[10px] break-all">{log.actorId || "—"}</span>
                                                        </div>

                                                        {/* Target */}
                                                        <div className="flex flex-col gap-1">
                                                            <span className="text-chrome-500 uppercase tracking-wider font-semibold text-[10px]">Target</span>
                                                            {log.targetId ? (
                                                                <Link
                                                                    href={log.targetType === "server" ? `/admin/servers/${log.targetId}` : `/admin/users/${log.targetId}`}
                                                                    className="text-brand-gold hover:underline font-mono text-[11px] break-all"
                                                                >
                                                                    {log.targetId}
                                                                </Link>
                                                            ) : (
                                                                <span className="text-chrome-400">—</span>
                                                            )}
                                                            {log.targetType && (
                                                                <span className="text-chrome-600">{log.targetType}</span>
                                                            )}
                                                        </div>

                                                        {/* Connection Info */}
                                                        <div className="flex flex-col gap-1">
                                                            <span className="text-chrome-500 uppercase tracking-wider font-semibold text-[10px]">Connection</span>
                                                            <span className="text-chrome-300 font-mono">{log.ipAddress || "No IP recorded"}</span>
                                                            <span className="text-chrome-600" title={log.userAgent || undefined}>
                                                                {truncateUA(log.userAgent)}
                                                            </span>
                                                        </div>

                                                        {/* Timestamp */}
                                                        <div className="flex flex-col gap-1">
                                                            <span className="text-chrome-500 uppercase tracking-wider font-semibold text-[10px]">Timestamp</span>
                                                            <span className="text-chrome-300">{formatTimestamp(log.createdAt)}</span>
                                                            <span className="text-chrome-600 font-mono text-[10px]">{log.id}</span>
                                                        </div>
                                                    </div>

                                                    {/* Metadata */}
                                                    {log.metadata && (
                                                        <div className="mt-4">
                                                            <span className="text-chrome-500 uppercase tracking-wider font-semibold text-[10px]">Metadata</span>
                                                            <pre className="mt-1.5 p-3 rounded bg-black/40 border border-white/5 text-xs text-chrome-400 overflow-x-auto max-h-48 font-mono">
                                                                {JSON.stringify(log.metadata, null, 2)}
                                                            </pre>
                                                        </div>
                                                    )}

                                                    {/* Full User Agent */}
                                                    {log.userAgent && (
                                                        <div className="mt-3">
                                                            <span className="text-chrome-500 uppercase tracking-wider font-semibold text-[10px]">Full User Agent</span>
                                                            <p className="mt-1 text-xs text-chrome-500 font-mono break-all leading-relaxed">
                                                                {log.userAgent}
                                                            </p>
                                                        </div>
                                                    )}
                                                </div>
                                            </td>
                                        )}
                                    </tr>
                                )
                            })
                        )}
                    </tbody>
                </table>
            </div>

            {/* ─── Pagination ─── */}
            {totalPages > 1 && (
                <div className="flex flex-col sm:flex-row items-center justify-between p-4 border-t border-white/5 bg-black/20 gap-4">
                    <div className="text-sm text-chrome-500">
                        Showing {((page - 1) * pageSize) + 1} to {Math.min(page * pageSize, total)} of {total} events
                    </div>
                    <div className="flex items-center gap-2">
                        <button
                            onClick={() => setPage(1)}
                            disabled={page === 1 || isPending}
                            className="px-2 py-1.5 text-sm font-medium border border-white/10 rounded hover:bg-white/5 disabled:opacity-30 transition-colors text-chrome-300"
                        >
                            ««
                        </button>
                        <button
                            onClick={() => setPage(p => Math.max(1, p - 1))}
                            disabled={page === 1 || isPending}
                            className="px-3 py-1.5 text-sm font-medium border border-white/10 rounded hover:bg-white/5 disabled:opacity-30 transition-colors text-chrome-300"
                        >
                            Previous
                        </button>
                        <div className="text-sm font-medium text-white px-3">
                            Page {page} of {totalPages}
                        </div>
                        <button
                            onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                            disabled={page >= totalPages || isPending}
                            className="px-3 py-1.5 text-sm font-medium border border-white/10 rounded hover:bg-white/5 disabled:opacity-30 transition-colors text-chrome-300"
                        >
                            Next
                        </button>
                        <button
                            onClick={() => setPage(totalPages)}
                            disabled={page >= totalPages || isPending}
                            className="px-2 py-1.5 text-sm font-medium border border-white/10 rounded hover:bg-white/5 disabled:opacity-30 transition-colors text-chrome-300"
                        >
                            »»
                        </button>
                    </div>
                </div>
            )}
        </div>
    )
}
