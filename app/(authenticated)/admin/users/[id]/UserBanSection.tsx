"use client"

import { useState, useTransition } from "react"
import { issueBan, liftBan, resolveFlag } from "@/app/(authenticated)/admin/bans/actions"
import { useRouter } from "next/navigation"
import { Dialog } from "@/components/ui/Dialog"

interface BanEntry {
    id: string
    reason: string | null
    expiresAt: string | null
    active: boolean
    liftedAt: string | null
    createdAt: string
    issuedBy: { name: string | null }
}

interface FlagEntry {
    id: string
    type: string
    severity: string
    message: string
    metadata: Record<string, unknown> | null
    resolved: boolean
    resolvedAt: string | null
    createdAt: string
}

interface ConnectionLogEntry {
    id: string
    ipAddress: string
    fingerprint: string | null
    userAgent: string | null
    createdAt: string
}

interface UserBanSectionProps {
    userId: string
    userName: string
    bans: BanEntry[]
    flags: FlagEntry[]
    connectionLogs: ConnectionLogEntry[]
    connectionLogTotal: number
}

const FLAG_LABELS: Record<string, { label: string; color: string }> = {
    ban_evasion: { label: "Ban Evasion", color: "text-red-400 bg-red-500/10 border-red-500/30" },
    duplicate_steam: { label: "Duplicate Steam", color: "text-amber-400 bg-amber-500/10 border-amber-500/30" },
    ip_match: { label: "IP Match", color: "text-orange-400 bg-orange-500/10 border-orange-500/30" },
    fingerprint_match: { label: "Fingerprint Match", color: "text-red-400 bg-red-500/10 border-red-500/30" },
}

const SEVERITY_COLORS: Record<string, string> = {
    info: "text-blue-400",
    warning: "text-amber-400",
    critical: "text-red-400",
}

export function UserBanSection({ userId, userName, bans, flags, connectionLogs, connectionLogTotal }: UserBanSectionProps) {
    const [isPending, startTransition] = useTransition()
    const router = useRouter()

    // Ban dialog
    const [showBanDialog, setShowBanDialog] = useState(false)
    const [banReason, setBanReason] = useState("")
    const [banDuration, setBanDuration] = useState<string>("permanent")
    const [customMinutes, setCustomMinutes] = useState("")
    const [error, setError] = useState<string | null>(null)

    // Lift ban dialog
    const [liftBanId, setLiftBanId] = useState<string | null>(null)

    // Tabs
    const [activeTab, setActiveTab] = useState<"bans" | "flags" | "logs">("flags")

    const activeBan = bans.find((b) => b.active && (!b.expiresAt || new Date(b.expiresAt) > new Date()))
    const unresolvedFlags = flags.filter((f) => !f.resolved)

    const handleBan = () => {
        setError(null)
        let durationMins: number | null = null

        if (banDuration !== "permanent") {
            if (banDuration === "custom") {
                durationMins = parseInt(customMinutes)
                if (isNaN(durationMins) || durationMins < 1) {
                    setError("Enter a valid number of minutes")
                    return
                }
            } else {
                durationMins = parseInt(banDuration)
            }
        }

        startTransition(async () => {
            try {
                await issueBan(userId, banReason || null, durationMins)
                setShowBanDialog(false)
                setBanReason("")
                setBanDuration("permanent")
                setCustomMinutes("")
                router.refresh()
            } catch (err) {
                setError(err instanceof Error ? err.message : "Failed to issue ban")
            }
        })
    }

    const handleLiftBan = () => {
        if (!liftBanId) return
        startTransition(async () => {
            try {
                await liftBan(liftBanId)
                setLiftBanId(null)
                router.refresh()
            } catch (err) {
                setError(err instanceof Error ? err.message : "Failed to lift ban")
            }
        })
    }

    const handleResolveFlag = (flagId: string) => {
        startTransition(async () => {
            try {
                await resolveFlag(flagId)
                router.refresh()
            } catch (err) {
                setError(err instanceof Error ? err.message : "Failed to resolve flag")
            }
        })
    }

    return (
        <div className="flex flex-col gap-6">
            {/* Ban Status + Issue Ban Button */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                    <h2 className="text-sm font-semibold text-chrome-500 uppercase tracking-wider">
                        Moderation
                    </h2>
                    {activeBan && (
                        <span className="px-2 py-0.5 text-xs font-semibold rounded bg-red-500/10 text-red-400 border border-red-500/30">
                            BANNED
                        </span>
                    )}
                    {unresolvedFlags.length > 0 && (
                        <span className="px-2 py-0.5 text-xs font-semibold rounded bg-amber-500/10 text-amber-400 border border-amber-500/30">
                            {unresolvedFlags.length} FLAG{unresolvedFlags.length > 1 ? "S" : ""}
                        </span>
                    )}
                </div>
                <button
                    onClick={() => setShowBanDialog(true)}
                    disabled={isPending}
                    className="px-4 py-2 text-sm font-medium bg-red-500/10 text-red-400 border border-red-500/30 rounded hover:bg-red-500/20 transition-colors disabled:opacity-50"
                >
                    {activeBan ? "Re-issue Ban" : "Issue Ban"}
                </button>
            </div>

            {/* Tabs */}
            <div className="flex gap-1 border-b border-white/5">
                {(["flags", "bans", "logs"] as const).map((tab) => (
                    <button
                        key={tab}
                        onClick={() => setActiveTab(tab)}
                        className={`px-4 py-2 text-xs font-semibold uppercase tracking-wider transition-colors border-b-2 -mb-px ${activeTab === tab
                            ? "text-brand-gold border-brand-gold"
                            : "text-chrome-500 border-transparent hover:text-chrome-300"
                            }`}
                    >
                        {tab}
                        {tab === "flags" && unresolvedFlags.length > 0 && (
                            <span className="ml-1.5 px-1.5 py-0.5 text-[10px] rounded-full bg-red-500/20 text-red-400">
                                {unresolvedFlags.length}
                            </span>
                        )}
                    </button>
                ))}
            </div>

            {/* Flags Tab */}
            {activeTab === "flags" && (
                <div className="flex flex-col gap-3">
                    {flags.length === 0 ? (
                        <p className="text-sm text-chrome-600 italic py-4 text-center">No flags on this account.</p>
                    ) : (
                        flags.map((flag) => {
                            const style = FLAG_LABELS[flag.type] || { label: flag.type, color: "text-chrome-400 bg-white/5 border-white/10" }
                            const meta = flag.metadata ?? null
                            return (
                                <div
                                    key={flag.id}
                                    className={`border rounded-lg p-4 ${flag.resolved ? "opacity-50 border-white/5 bg-black/10" : `${style.color}`}`}
                                >
                                    <div className="flex items-start justify-between gap-3">
                                        <div className="flex flex-col gap-1 min-w-0 flex-1">
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <span className={`text-xs font-bold uppercase tracking-wider ${SEVERITY_COLORS[flag.severity] || "text-chrome-400"}`}>
                                                    {flag.severity}
                                                </span>
                                                <span className="text-xs font-semibold text-chrome-300">{style.label}</span>
                                                {flag.resolved && (
                                                    <span className="text-[10px] text-green-400 uppercase font-bold">Resolved</span>
                                                )}
                                            </div>
                                            <p className="text-sm text-chrome-300">{flag.message}</p>
                                            {meta && (
                                                <details className="mt-1">
                                                    <summary className="text-xs text-chrome-500 cursor-pointer hover:text-chrome-300">Details</summary>
                                                    <pre className="mt-1 text-xs text-chrome-500 bg-black/30 rounded p-2 overflow-x-auto whitespace-pre-wrap break-all">
                                                        {JSON.stringify(meta, null, 2)}
                                                    </pre>
                                                </details>
                                            )}
                                            <span className="text-[10px] text-chrome-600 mt-1">
                                                {new Date(flag.createdAt).toLocaleString()}
                                            </span>
                                        </div>
                                        {!flag.resolved && (
                                            <button
                                                onClick={() => handleResolveFlag(flag.id)}
                                                disabled={isPending}
                                                className="px-3 py-1 text-xs font-medium text-chrome-400 border border-white/10 rounded hover:bg-white/5 transition-colors shrink-0 disabled:opacity-50"
                                            >
                                                Resolve
                                            </button>
                                        )}
                                    </div>
                                </div>
                            )
                        })
                    )}
                </div>
            )}

            {/* Bans Tab */}
            {activeTab === "bans" && (
                <div className="flex flex-col gap-3">
                    {bans.length === 0 ? (
                        <p className="text-sm text-chrome-600 italic py-4 text-center">No ban history.</p>
                    ) : (
                        bans.map((ban) => {
                            const isActive = ban.active && (!ban.expiresAt || new Date(ban.expiresAt) > new Date())
                            return (
                                <div
                                    key={ban.id}
                                    className={`border rounded-lg p-4 ${isActive
                                        ? "border-red-500/30 bg-red-500/5"
                                        : "border-white/5 bg-black/10 opacity-60"
                                        }`}
                                >
                                    <div className="flex items-start justify-between gap-3">
                                        <div className="flex flex-col gap-1 min-w-0 flex-1">
                                            <div className="flex items-center gap-2">
                                                <span className={`text-xs font-bold uppercase tracking-wider ${isActive ? "text-red-400" : "text-chrome-500"}`}>
                                                    {isActive ? (ban.expiresAt ? "TEMP BAN" : "PERMANENT") : "LIFTED"}
                                                </span>
                                            </div>
                                            {ban.reason && (
                                                <p className="text-sm text-chrome-300">{ban.reason}</p>
                                            )}
                                            <div className="flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-chrome-600 mt-1">
                                                <span>Issued: {new Date(ban.createdAt).toLocaleString()}</span>
                                                <span>By: {ban.issuedBy.name || "Unknown"}</span>
                                                {ban.expiresAt && <span>Expires: {new Date(ban.expiresAt).toLocaleString()}</span>}
                                                {ban.liftedAt && <span>Lifted: {new Date(ban.liftedAt).toLocaleString()}</span>}
                                            </div>
                                        </div>
                                        {isActive && (
                                            <button
                                                onClick={() => setLiftBanId(ban.id)}
                                                disabled={isPending}
                                                className="px-3 py-1 text-xs font-medium text-green-400 border border-green-500/30 rounded hover:bg-green-500/10 transition-colors shrink-0 disabled:opacity-50"
                                            >
                                                Lift Ban
                                            </button>
                                        )}
                                    </div>
                                </div>
                            )
                        })
                    )}
                </div>
            )}

            {/* Connection Logs Tab */}
            {activeTab === "logs" && (
                <div className="flex flex-col gap-2">
                    {connectionLogs.length === 0 ? (
                        <p className="text-sm text-chrome-600 italic py-4 text-center">No connection logs recorded yet.</p>
                    ) : (
                        <>
                            <div className="overflow-x-auto">
                                <table className="w-full text-xs">
                                    <thead>
                                        <tr className="text-chrome-500 uppercase tracking-wider border-b border-white/5">
                                            <th className="text-left py-2 px-3 font-semibold">IP</th>
                                            <th className="text-left py-2 px-3 font-semibold">Fingerprint</th>
                                            <th className="text-left py-2 px-3 font-semibold">User Agent</th>
                                            <th className="text-left py-2 px-3 font-semibold">Time</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {connectionLogs.map((log) => (
                                            <tr key={log.id} className="border-b border-white/5 hover:bg-white/5">
                                                <td className="py-2 px-3 font-mono text-chrome-300">{log.ipAddress}</td>
                                                <td className="py-2 px-3 font-mono text-chrome-500 max-w-32 truncate" title={log.fingerprint || undefined}>
                                                    {log.fingerprint ? log.fingerprint.slice(0, 12) + "..." : "—"}
                                                </td>
                                                <td className="py-2 px-3 text-chrome-500 max-w-48 truncate" title={log.userAgent || undefined}>
                                                    {log.userAgent ? log.userAgent.slice(0, 50) + (log.userAgent.length > 50 ? "..." : "") : "—"}
                                                </td>
                                                <td className="py-2 px-3 text-chrome-600 whitespace-nowrap">
                                                    {new Date(log.createdAt).toLocaleString()}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                            {connectionLogTotal > connectionLogs.length && (
                                <p className="text-xs text-chrome-600 text-center py-2">
                                    Showing {connectionLogs.length} of {connectionLogTotal} logs
                                </p>
                            )}
                        </>
                    )}
                </div>
            )}

            {/* Issue Ban Dialog */}
            <Dialog
                isOpen={showBanDialog}
                onClose={() => !isPending && setShowBanDialog(false)}
                title={`Ban ${userName}`}
                description="Issue a ban to this user. They will be removed from all queues and shown a ban notice on their dashboard."
                footer={
                    <>
                        <button
                            onClick={() => setShowBanDialog(false)}
                            disabled={isPending}
                            className="px-4 py-2 text-sm font-medium text-chrome-400 hover:text-white transition-colors disabled:opacity-50"
                        >
                            Cancel
                        </button>
                        <button
                            onClick={handleBan}
                            disabled={isPending}
                            className="px-4 py-2 text-sm font-medium rounded bg-red-500/20 text-red-400 border border-red-500/30 hover:bg-red-500/30 transition-colors disabled:opacity-50"
                        >
                            {isPending ? "Banning..." : "Confirm Ban"}
                        </button>
                    </>
                }
            >
                <div className="flex flex-col gap-4">
                    {/* Duration */}
                    <div>
                        <label className="text-xs text-chrome-500 uppercase tracking-wider font-semibold mb-2 block">Duration</label>
                        <div className="flex flex-wrap gap-2">
                            {[
                                { label: "1 Hour", value: "60" },
                                { label: "24 Hours", value: "1440" },
                                { label: "7 Days", value: "10080" },
                                { label: "30 Days", value: "43200" },
                                { label: "Custom", value: "custom" },
                                { label: "Permanent", value: "permanent" },
                            ].map((opt) => (
                                <button
                                    key={opt.value}
                                    type="button"
                                    onClick={() => setBanDuration(opt.value)}
                                    className={`px-3 py-1.5 text-xs font-medium rounded border transition-colors ${banDuration === opt.value
                                        ? opt.value === "permanent"
                                            ? "bg-red-500/20 text-red-400 border-red-500/40"
                                            : "bg-brand-gold/10 text-brand-gold border-brand-gold/30"
                                        : "bg-black/20 text-chrome-500 border-white/5 hover:border-white/10"
                                        }`}
                                >
                                    {opt.label}
                                </button>
                            ))}
                        </div>
                        {banDuration === "custom" && (
                            <input
                                type="number"
                                min={1}
                                placeholder="Minutes"
                                value={customMinutes}
                                onChange={(e) => setCustomMinutes(e.target.value)}
                                className="mt-2 w-full bg-white/5 border border-white/10 rounded px-3 py-2 text-sm text-chrome-200 focus:outline-none focus:border-brand-gold/50 placeholder:text-chrome-600"
                            />
                        )}
                    </div>

                    {/* Reason */}
                    <div>
                        <label className="text-xs text-chrome-500 uppercase tracking-wider font-semibold mb-2 block">Reason (optional)</label>
                        <textarea
                            value={banReason}
                            onChange={(e) => setBanReason(e.target.value)}
                            placeholder="Reason for ban..."
                            rows={3}
                            className="w-full bg-white/5 border border-white/10 rounded px-3 py-2 text-sm text-chrome-200 focus:outline-none focus:border-brand-gold/50 placeholder:text-chrome-600 resize-none"
                        />
                    </div>

                    {error && (
                        <div className="p-3 bg-red-500/10 border border-red-500/30 rounded text-red-400 text-sm">
                            {error}
                        </div>
                    )}
                </div>
            </Dialog>

            {/* Lift Ban Dialog */}
            <Dialog
                isOpen={liftBanId !== null}
                onClose={() => !isPending && setLiftBanId(null)}
                title="Lift Ban"
                description={`Are you sure you want to lift the ban on ${userName}? They will be able to join queues again.`}
                footer={
                    <>
                        <button
                            onClick={() => setLiftBanId(null)}
                            disabled={isPending}
                            className="px-4 py-2 text-sm font-medium text-chrome-400 hover:text-white transition-colors disabled:opacity-50"
                        >
                            Cancel
                        </button>
                        <button
                            onClick={handleLiftBan}
                            disabled={isPending}
                            className="px-4 py-2 text-sm font-medium rounded bg-green-500/10 text-green-400 border border-green-500/30 hover:bg-green-500/20 transition-colors disabled:opacity-50"
                        >
                            {isPending ? "Lifting..." : "Confirm Lift"}
                        </button>
                    </>
                }
            />
        </div>
    )
}
