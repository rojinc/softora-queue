"use client"

import { useState, useCallback } from "react"
import { useQueueWS } from "@/hooks/useQueueWS"

// ─── Types ───────────────────────────────────────────────

interface ServerData {
    id: string
    name: string
    slots: number
    status: string
    allowlistEnabled: boolean
    playerCount: number
    queueCount: number
    queues: { name: string; priority: number }[]
}

interface HealthCheck {
    ok: boolean
    latencyMs: number | null
}

interface LiveData {
    status: string
    playerCount: number
    queueCount: number
}

interface Props {
    servers: ServerData[]
    redisHealth: HealthCheck
    dbHealth: HealthCheck
}

// ─── Helpers ─────────────────────────────────────────────

function statusDot(status: string) {
    if (status === "online" || status === "operational")
        return "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,.5)]"
    if (status === "maintenance")
        return "bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,.4)]"
    return "bg-chrome-600"
}

function statusLabel(status: string) {
    if (status === "online") return "Online"
    if (status === "maintenance") return "Maintenance"
    return "Offline"
}

function statusTextColor(status: string) {
    if (status === "online" || status === "operational") return "text-emerald-400"
    if (status === "maintenance") return "text-amber-400"
    return "text-chrome-500"
}

// ─── Component ───────────────────────────────────────────

export function ServerStatusClient({ servers, redisHealth, dbHealth }: Props) {
    const [liveData, setLiveData] = useState<Record<string, LiveData>>({})

    // Subscribe to Socket.IO events for real-time status updates
    useQueueWS(
        useCallback((event) => {
            // Apply status directly from the event payload
            if (event.type === "server:status" && event.data?.status) {
                const newStatus = event.data.status as string
                const isDown = newStatus === "offline" || newStatus === "restarting"
                setLiveData((prev) => ({
                    ...prev,
                    [event.serverId]: {
                        status: newStatus,
                        playerCount: isDown ? 0 : (event.payload?.playerCount ?? prev[event.serverId]?.playerCount ?? 0),
                        queueCount: isDown ? 0 : (event.payload?.queueCount ?? prev[event.serverId]?.queueCount ?? 0),
                    },
                }))
            }
            // Apply enriched counts from any queue:update event
            if (event.type === "queue:update" && event.payload) {
                setLiveData((prev) => ({
                    ...prev,
                    [event.serverId]: {
                        status: event.payload!.status ?? prev[event.serverId]?.status ?? "online",
                        playerCount: event.payload!.playerCount ?? prev[event.serverId]?.playerCount ?? 0,
                        queueCount: event.payload!.queueCount ?? prev[event.serverId]?.queueCount ?? 0,
                    },
                }))
            }
        }, [])
    )

    // Merge SSR data with live data
    const mergedServers = servers.map((s) => {
        const live = liveData[s.id]
        return {
            ...s,
            status: live?.status ?? s.status,
            playerCount: live?.playerCount ?? s.playerCount,
            queueCount: live?.queueCount ?? s.queueCount,
        }
    })

    // Derive aggregate stats from merged data
    const totalPlayers = mergedServers.reduce((a, s) => a + s.playerCount, 0)
    const totalSlots = mergedServers.reduce((a, s) => a + s.slots, 0)
    const totalQueue = mergedServers.reduce((a, s) => a + s.queueCount, 0)
    const onlineCount = mergedServers.filter((s) => s.status === "online").length

    const allOnline = onlineCount === mergedServers.length && redisHealth.ok && dbHealth.ok
    const overallStatus = allOnline
        ? "All Systems Operational"
        : mergedServers.length === 0
            ? "No Servers Configured"
            : "Partial Outage"

    return (
        <div className="w-full max-w-5xl animate-in fade-in slide-in-from-bottom-4 duration-500 ease-out">
            {/* Header */}
            <div className="mb-8 pl-2">
                <h1 className="text-3xl font-bold tracking-tight text-white mb-2">
                    System Status
                </h1>
                <p className="text-chrome-400">
                    Real-time monitoring of the FiveM queue environments and infrastructure.
                </p>
            </div>

            {/* Overall banner */}
            <div className={`
                mb-8 rounded-lg border px-6 py-4 flex items-center gap-4
                ${allOnline
                    ? "border-emerald-500/20 bg-emerald-500/5"
                    : "border-amber-500/20 bg-amber-500/5"
                }
            `}>
                <span className={`block w-3 h-3 rounded-full shrink-0 ${allOnline ? statusDot("online") : statusDot("maintenance")}`} />
                <span className={`font-semibold text-sm ${allOnline ? "text-emerald-400" : "text-amber-400"}`}>
                    {overallStatus}
                </span>
                <span className="ml-auto text-xs text-chrome-500 tabular-nums">
                    {totalPlayers} players online across {mergedServers.length} server{mergedServers.length !== 1 ? "s" : ""}
                </span>
            </div>

            {/* Aggregate stats strip */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-8">
                <MiniStat label="Servers Online" value={`${onlineCount} / ${mergedServers.length}`} />
                <MiniStat label="Total Players" value={totalPlayers} />
                <MiniStat label="Total Capacity" value={`${totalSlots} slots`} />
                <MiniStat label="In Queue" value={totalQueue} highlight={totalQueue > 0} />
            </div>

            {/* Server list */}
            <div className="mb-3 pl-1">
                <h2 className="text-sm font-semibold text-chrome-400 uppercase tracking-wider">Game Servers</h2>
            </div>

            <div className="flex flex-col gap-3 mb-10">
                {mergedServers.length === 0 ? (
                    <div className="text-center py-16 text-chrome-500">
                        <p className="text-lg font-medium">No servers configured</p>
                        <p className="text-sm mt-1">Servers will appear here once an admin creates them.</p>
                    </div>
                ) : (
                    mergedServers.map((server) => {
                        const fillPct = server.slots > 0
                            ? Math.min(100, (server.playerCount / server.slots) * 100)
                            : 0
                        const isFull = server.playerCount >= server.slots
                        const isOffline = server.status === "offline"
                        const isMaintenance = server.status === "maintenance"

                        return (
                            <div
                                key={server.id}
                                className={`
                                    rounded-lg border transition-colors
                                    ${isOffline
                                        ? "border-chrome-800 bg-chrome-950/80 opacity-60"
                                        : isMaintenance
                                            ? "border-amber-500/15 bg-chrome-950/60"
                                            : "border-chrome-800 bg-chrome-950/50"
                                    }
                                `}
                            >
                                <div className="px-6 py-5 flex flex-col lg:flex-row lg:items-center gap-5">
                                    {/* Identity */}
                                    <div className="flex items-center gap-4 lg:min-w-55">
                                        <div className="relative shrink-0">
                                            <span className={`block w-2.5 h-2.5 rounded-full ${statusDot(server.status)}`} />
                                            {server.status === "online" && (
                                                <span className="absolute inset-0 rounded-full bg-emerald-400/40 animate-ping" />
                                            )}
                                        </div>
                                        <div>
                                            <h3 className={`text-[15px] font-semibold leading-tight ${isOffline ? "text-chrome-500" : "text-white"}`}>
                                                {server.name}
                                            </h3>
                                            <p className={`text-xs mt-0.5 ${statusTextColor(server.status)}`}>
                                                {statusLabel(server.status)}
                                                {server.allowlistEnabled && (
                                                    <span className="ml-2 text-chrome-600">Private</span>
                                                )}
                                            </p>
                                        </div>
                                    </div>

                                    {/* Capacity */}
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-center justify-between mb-1.5">
                                            <span className="text-xs text-chrome-500">Capacity</span>
                                            <span className={`text-xs tabular-nums ${isOffline ? "text-chrome-600" : isFull ? "text-brand-gold" : "text-chrome-400"}`}>
                                                {server.playerCount} / {server.slots}
                                            </span>
                                        </div>
                                        <div className="h-1.5 w-full rounded-full bg-white/5 overflow-hidden">
                                            <div
                                                className={`h-full rounded-full transition-all duration-700 ease-out ${isOffline
                                                        ? "bg-chrome-700"
                                                        : isMaintenance
                                                            ? "bg-amber-500/60"
                                                            : isFull
                                                                ? "bg-brand-gold"
                                                                : "bg-emerald-500/70"
                                                    }`}
                                                style={{ width: `${isOffline ? 0 : fillPct}%` }}
                                            />
                                        </div>
                                    </div>

                                    {/* Stats */}
                                    <div className="flex items-center gap-6 lg:gap-8 lg:ml-4">
                                        <InlineStat
                                            label="Queue"
                                            value={server.queueCount}
                                            highlight={server.queueCount > 0 && !isOffline}
                                            muted={isOffline}
                                        />
                                        <InlineStat
                                            label="Tiers"
                                            value={server.queues.length}
                                            muted={isOffline}
                                        />
                                        <InlineStat
                                            label="Available"
                                            value={isOffline ? "-" : Math.max(0, server.slots - server.playerCount)}
                                            muted={isOffline}
                                        />
                                    </div>
                                </div>

                                {/* Queue tier pills */}
                                {server.queues.length > 0 && !isOffline && (
                                    <div className="px-6 pb-4 pt-0 flex items-center gap-1.5 flex-wrap">
                                        {server.queues.map((q) => (
                                            <span
                                                key={q.name}
                                                className="px-2 py-0.5 text-[10px] font-medium tracking-wide uppercase rounded bg-white/4 text-chrome-500 border border-white/6"
                                            >
                                                {q.name}
                                            </span>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )
                    })
                )}
            </div>

            {/* Infrastructure section (commented out in original) */}
            <div className="grid gap-3 md:grid-cols-2 mb-6">
            </div>
        </div>
    )
}

// ─── Sub-components ──────────────────────────────────────

function MiniStat({
    label,
    value,
    highlight = false,
}: {
    label: string
    value: string | number
    highlight?: boolean
}) {
    return (
        <div className="rounded-lg border border-chrome-800 bg-chrome-950/50 px-4 py-3">
            <p className="text-[10px] text-chrome-600 uppercase tracking-wider font-semibold mb-1">{label}</p>
            <p className={`text-lg font-bold tabular-nums ${highlight ? "text-brand-gold" : "text-chrome-200"}`}>
                {value}
            </p>
        </div>
    )
}

function InlineStat({
    label,
    value,
    highlight = false,
    muted = false,
}: {
    label: string
    value: number | string
    highlight?: boolean
    muted?: boolean
}) {
    return (
        <div className="text-center min-w-12">
            <p className="text-[10px] text-chrome-600 uppercase tracking-wider mb-0.5">{label}</p>
            <p className={`text-base font-semibold leading-none tabular-nums ${muted ? "text-chrome-600" : highlight ? "text-brand-gold" : "text-chrome-300"
                }`}>
                {value}
            </p>
        </div>
    )
}
