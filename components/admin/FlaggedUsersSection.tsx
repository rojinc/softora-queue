"use client"

import { useState, useTransition } from "react"
import Image from "next/image"
import Link from "next/link"
import { resolveFlag } from "@/app/(authenticated)/admin/bans/actions"

interface Flag {
    id: string
    type: string
    severity: string
    message: string
    metadata: Record<string, unknown> | null
    createdAt: string
    user: {
        id: string
        name: string | null
        image: string | null
        discordId: string | null
        steamHex: string | null
    }
}

const severityConfig: Record<string, { bg: string; border: string; text: string; label: string }> = {
    critical: { bg: "bg-red-500/10", border: "border-red-500/30", text: "text-red-400", label: "Critical" },
    warning: { bg: "bg-yellow-500/10", border: "border-yellow-500/30", text: "text-yellow-400", label: "Warning" },
    info: { bg: "bg-blue-500/10", border: "border-blue-500/30", text: "text-blue-400", label: "Info" },
}

const typeLabels: Record<string, string> = {
    ban_evasion: "Ban Evasion",
    duplicate_steam: "Duplicate Steam",
    ip_match: "IP Match",
    fingerprint_match: "Fingerprint Match",
}

export function FlaggedUsersSection({ flags: initialFlags }: { flags: Flag[] }) {
    const [flags, setFlags] = useState(initialFlags)
    const [isPending, startTransition] = useTransition()
    const [expandedId, setExpandedId] = useState<string | null>(null)
    const [resolvingId, setResolvingId] = useState<string | null>(null)

    function handleResolve(flagId: string) {
        setResolvingId(flagId)
        startTransition(async () => {
            await resolveFlag(flagId)
            setFlags(prev => prev.filter(f => f.id !== flagId))
            setResolvingId(null)
        })
    }

    if (flags.length === 0) return null

    return (
        <div className="bg-black/30 border border-red-500/20 rounded-lg overflow-hidden">
            <div className="p-4 border-b border-red-500/20 bg-red-500/5 flex items-center justify-between">
                <div className="flex items-center gap-2">
                    <span className="text-red-400 text-lg">⚠</span>
                    <h2 className="text-sm font-semibold text-red-400 uppercase tracking-wider">
                        Flagged Users
                    </h2>
                    <span className="ml-1 px-2 py-0.5 text-xs font-bold rounded-full bg-red-500/20 text-red-400 border border-red-500/30">
                        {flags.length}
                    </span>
                </div>
                <p className="text-xs text-chrome-500 hidden sm:block">
                    Users requiring admin review
                </p>
            </div>

            <div className={`divide-y divide-white/5 ${isPending ? "opacity-50 pointer-events-none" : ""}`}>
                {flags.map(flag => {
                    const sev = severityConfig[flag.severity] || severityConfig.info
                    const isExpanded = expandedId === flag.id

                    return (
                        <div key={flag.id} className="p-4 hover:bg-white/2 transition-colors">
                            <div className="flex items-start gap-3">
                                {/* User avatar + name */}
                                <Link
                                    href={`/admin/users/${flag.user.id}`}
                                    className="flex items-center gap-2.5 shrink-0 hover:opacity-80 transition-opacity"
                                >
                                    {flag.user.image ? (
                                        <Image
                                            src={flag.user.image}
                                            alt=""
                                            width={36}
                                            height={36}
                                            className="w-9 h-9 rounded-full border border-white/10"
                                        />
                                    ) : (
                                        <div className="w-9 h-9 rounded-full bg-white/5 border border-white/10 flex items-center justify-center text-sm text-chrome-400">
                                            {flag.user.name?.charAt(0) || "?"}
                                        </div>
                                    )}
                                </Link>

                                {/* Flag details */}
                                <div className="flex-1 min-w-0">
                                    <div className="flex flex-wrap items-center gap-2 mb-1">
                                        <Link
                                            href={`/admin/users/${flag.user.id}`}
                                            className="text-white font-medium text-sm hover:text-brand-gold transition-colors"
                                        >
                                            {flag.user.name || "Unknown"}
                                        </Link>
                                        <span className={`px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded ${sev.bg} ${sev.text} ${sev.border} border`}>
                                            {sev.label}
                                        </span>
                                        <span className="px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider rounded bg-white/5 text-chrome-400 border border-white/10">
                                            {typeLabels[flag.type] || flag.type}
                                        </span>
                                    </div>

                                    <p className="text-sm text-chrome-400 leading-relaxed">
                                        {flag.message}
                                    </p>

                                    {/* Identifiers row */}
                                    <div className="flex flex-wrap gap-3 mt-1.5 text-xs text-chrome-500">
                                        {flag.user.discordId && (
                                            <span className="font-mono">{flag.user.discordId}</span>
                                        )}
                                        {flag.user.steamHex && (
                                            <span className="font-mono">{flag.user.steamHex}</span>
                                        )}
                                        <span>
                                            {new Date(flag.createdAt).toLocaleDateString(undefined, {
                                                month: "short",
                                                day: "numeric",
                                                hour: "2-digit",
                                                minute: "2-digit",
                                            })}
                                        </span>
                                    </div>

                                    {/* Expandable metadata */}
                                    {flag.metadata && (
                                        <button
                                            onClick={() => setExpandedId(isExpanded ? null : flag.id)}
                                            className="mt-2 text-xs text-chrome-500 hover:text-chrome-300 transition-colors"
                                        >
                                            {isExpanded ? "▾ Hide details" : "▸ Show details"}
                                        </button>
                                    )}
                                    {isExpanded && flag.metadata && (
                                        <pre className="mt-2 p-2.5 rounded bg-black/40 border border-white/5 text-xs text-chrome-400 overflow-x-auto max-h-40">
                                            {JSON.stringify(flag.metadata, null, 2)}
                                        </pre>
                                    )}
                                </div>

                                {/* Actions */}
                                <div className="flex items-center gap-2 shrink-0">
                                    <Link
                                        href={`/admin/users/${flag.user.id}`}
                                        className="px-2.5 py-1.5 text-xs font-medium rounded bg-white/5 text-chrome-300 border border-white/10 hover:bg-white/10 transition-colors"
                                    >
                                        View
                                    </Link>
                                    <button
                                        onClick={() => handleResolve(flag.id)}
                                        disabled={resolvingId === flag.id}
                                        className="px-2.5 py-1.5 text-xs font-medium rounded bg-green-500/10 text-green-400 border border-green-500/20 hover:bg-green-500/20 transition-colors disabled:opacity-50"
                                    >
                                        {resolvingId === flag.id ? "…" : "Resolve"}
                                    </button>
                                </div>
                            </div>
                        </div>
                    )
                })}
            </div>
        </div>
    )
}
