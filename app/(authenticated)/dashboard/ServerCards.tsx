"use client"

import { useState, useCallback } from "react"
import Link from "next/link"
import { useQueueWS } from "@/hooks/useQueueWS"

interface ServerProp {
    id: string
    name: string
    slots: number
    status: string
    allowlistEnabled: boolean
    offerTimeoutSecs: number
    joinTimeoutSecs: number
    queues: { name: string; priority: number }[]
    _count: { queueEntries: number }
}

interface LiveData {
    playerCount: number
    queueCount: number
    status: string
    userStatus: string | null
}

export function ServerCards({ servers }: { servers: ServerProp[] }) {
    const [liveData, setLiveData] = useState<Record<string, LiveData>>({})

    const fetchLiveData = useCallback(async () => {
        const results = await Promise.allSettled(
            servers.map(async (s) => {
                const res = await fetch(`/api/queue/status?serverId=${s.id}`)
                if (!res.ok) return null
                const data = await res.json()
                return { id: s.id, data }
            })
        )

        setLiveData((prev) => {
            const next = { ...prev }
            for (const result of results) {
                if (result.status !== "fulfilled" || !result.value) continue
                const { id, data } = result.value
                next[id] = {
                    status: data.serverStatus ?? prev[id]?.status ?? "online",
                    playerCount: data.serverPlayerCount ?? data.entry?.activePlayers ?? prev[id]?.playerCount ?? 0,
                    queueCount: data.serverQueueCount ?? data.entry?.totalInQueue ?? prev[id]?.queueCount ?? 0,
                    userStatus: data.entry?.status ?? data.playerSession?.status ?? null,
                }
            }
            return next
        })
    }, [servers])

    useQueueWS(
        useCallback((event) => {
            // Apply status directly from the event payload
            if (event.type === "server:status" && event.data?.status) {
                const newStatus = event.data!.status as string
                const isDown = newStatus === "offline" || newStatus === "restarting"
                setLiveData((prev) => ({
                    ...prev,
                    [event.serverId]: {
                        ...prev[event.serverId],
                        status: newStatus,
                        // Zero out counts immediately when server goes down
                        playerCount: isDown ? 0 : (event.payload?.playerCount ?? prev[event.serverId]?.playerCount ?? 0),
                        queueCount: isDown ? 0 : (event.payload?.queueCount ?? prev[event.serverId]?.queueCount ?? 0),
                        userStatus: isDown ? null : (prev[event.serverId]?.userStatus ?? null),
                    },
                }))
            }
            // Apply enriched counts from any queue:update event
            if (event.type === "queue:update" && event.payload) {
                setLiveData((prev) => ({
                    ...prev,
                    [event.serverId]: {
                        ...prev[event.serverId],
                        status: event.payload!.status ?? prev[event.serverId]?.status ?? "online",
                        playerCount: event.payload!.playerCount ?? prev[event.serverId]?.playerCount ?? 0,
                        queueCount: event.payload!.queueCount ?? prev[event.serverId]?.queueCount ?? 0,
                        userStatus: prev[event.serverId]?.userStatus ?? null,
                    },
                }))
            }
        }, []),
        fetchLiveData,
        15000
    )

    if (servers.length === 0) {
        return (
            <div className="text-center py-16 text-chrome-500">
                <p className="text-lg font-medium">No servers available</p>
                <p className="text-sm mt-1">Check back later or contact an administrator.</p>
            </div>
        )
    }

    return (
        <div className="flex flex-col gap-3">
            {servers.map((server) => {
                const live = liveData[server.id]
                const status = live?.status ?? server.status
                const playerCount = live?.playerCount ?? 0
                const queueCount = live?.queueCount ?? 0
                const fillPct = Math.min(100, (playerCount / server.slots) * 100)
                const isOffline = status === "offline"
                const isMaintenance = status === "maintenance"
                const isRestarting = status === "restarting"
                const isFull = playerCount >= server.slots

                return (
                    <Link key={server.id} href={`/dashboard/${server.id}`} className="group block w-full">
                        <div className={`
                            relative w-full rounded-lg border transition-colors duration-200
                            ${isOffline || isRestarting
                                ? "border-chrome-800 bg-chrome-950/80 opacity-60"
                                : isMaintenance
                                    ? "border-amber-500/15 bg-chrome-950/60"
                                    : "border-chrome-800 bg-chrome-950/50 hover:border-chrome-700"
                            }
                        `}>
                            {/* Main content row */}
                            <div className="px-6 py-5 flex flex-col lg:flex-row lg:items-center gap-5">

                                {/* Left: identity */}
                                <div className="flex items-center gap-4 lg:min-w-55">
                                    {/* Status dot */}
                                    <div className="relative shrink-0">
                                        <span className={`block w-2.5 h-2.5 rounded-full ${status === "online" ? "bg-emerald-400" : status === "restarting" ? "bg-blue-400" : status === "offline" ? "bg-chrome-600" : "bg-amber-400"
                                            }`} />
                                        {status === "online" && (
                                            <span className="absolute inset-0 rounded-full bg-emerald-400/40 animate-ping" />
                                        )}
                                        {status === "restarting" && (
                                            <span className="absolute inset-0 rounded-full bg-blue-400/40 animate-ping" />
                                        )}
                                    </div>
                                    <div>
                                        <h3 className={`text-[15px] font-semibold leading-tight ${isOffline || isRestarting ? "text-chrome-500" : "text-white"
                                            }`}>
                                            {server.name}
                                        </h3>
                                        <div className="flex items-center gap-1.5 mt-0.5">
                                            <p className="text-xs text-chrome-500">
                                                {status === "online" ? "Online" : status === "restarting" ? "Restarting..." : status === "offline" ? "Offline" : "Under maintenance"}
                                            </p>
                                            {live?.userStatus && (() => {
                                                const labels: Record<string, { text: string; cls: string }> = {
                                                    waiting: { text: "In Queue", cls: "text-brand-gold bg-brand-gold/10" },
                                                    offered: { text: "Slot Ready!", cls: "text-green-400 bg-green-500/10" },
                                                    accepted: { text: "Reserved", cls: "text-emerald-400 bg-emerald-500/10" },
                                                    connected: { text: "Playing", cls: "text-green-400 bg-green-500/10" },
                                                    recently_disconnected: { text: "Reconnect", cls: "text-amber-400 bg-amber-500/10" },
                                                }
                                                const info = labels[live.userStatus!]
                                                if (!info) return null
                                                return (
                                                    <span className={`px-1.5 py-0.5 text-[9px] font-bold tracking-wide uppercase rounded ${info.cls}`}>
                                                        {info.text}
                                                    </span>
                                                )
                                            })()}
                                        </div>
                                    </div>
                                </div>

                                {/* Center: capacity bar */}
                                <div className="flex-1 min-w-0">
                                    <div className="flex items-center justify-between mb-1.5">
                                        <span className="text-xs text-chrome-500">Capacity</span>
                                        <span className={`text-xs tabular-nums ${isOffline || isRestarting ? "text-chrome-600" : isFull ? "text-brand-gold" : "text-chrome-400"
                                            }`}>
                                            {playerCount} / {server.slots}
                                        </span>
                                    </div>
                                    <div className="h-1.5 w-full rounded-full bg-white/5 overflow-hidden">
                                        <div
                                            className={`h-full rounded-full transition-all duration-700 ease-out ${isOffline || isRestarting
                                                    ? "bg-chrome-700"
                                                    : isMaintenance
                                                        ? "bg-amber-500/60"
                                                        : isFull
                                                            ? "bg-brand-gold"
                                                            : "bg-emerald-500/70"
                                                }`}
                                            style={{ width: `${isOffline || isRestarting ? 0 : fillPct}%` }}
                                        />
                                    </div>
                                </div>

                                {/* Right: stats grid */}
                                <div className="flex items-center gap-6 lg:gap-8 lg:ml-4">
                                    <Stat
                                        label="Queue"
                                        value={queueCount}
                                        highlight={queueCount > 0 && !isOffline && !isRestarting}
                                        muted={isOffline || isRestarting}
                                    />
                                    <Stat
                                        label="Tiers"
                                        value={server.queues.length}
                                        muted={isOffline || isRestarting}
                                    />
                                    <Stat
                                        label="Type"
                                        value={server.allowlistEnabled ? "Private" : "Public"}
                                        muted={isOffline || isRestarting}
                                        textValue
                                    />

                                    {/* Arrow */}
                                    {!isOffline && !isRestarting && (
                                        <svg
                                            className="w-4 h-4 text-chrome-600 group-hover:text-chrome-400 transition-colors duration-200 hidden sm:block shrink-0"
                                            fill="none"
                                            viewBox="0 0 24 24"
                                            strokeWidth={2}
                                            stroke="currentColor"
                                        >
                                            <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
                                        </svg>
                                    )}
                                </div>
                            </div>

                            {/* Queue tier pills — only when there are tiers */}
                            {server.queues.length > 0 && !isOffline && !isRestarting && (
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
                    </Link>
                )
            })}
        </div>
    )
}

/* ── tiny stat helper ── */
function Stat({
    label,
    value,
    highlight = false,
    muted = false,
    textValue = false,
}: {
    label: string
    value: number | string
    highlight?: boolean
    muted?: boolean
    textValue?: boolean
}) {
    return (
        <div className="text-center min-w-12">
            <p className="text-[10px] text-chrome-600 uppercase tracking-wider mb-0.5">{label}</p>
            <p className={`font-semibold leading-none ${textValue ? "text-xs mt-0.5" : "text-base tabular-nums"
                } ${muted ? "text-chrome-600" : highlight ? "text-brand-gold" : "text-chrome-300"
                }`}>
                {value}
            </p>
        </div>
    )
}
