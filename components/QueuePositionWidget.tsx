"use client"

import { useState, useEffect, useCallback } from "react"
import Link from "next/link"
import { motion, AnimatePresence } from "framer-motion"
import { useQueueWS, useQueueStatusFetcher } from "@/hooks/useQueueWS"

interface QueueStatus {
    id: string
    serverId: string
    serverName: string
    status: string
    position: number
    totalInQueue: number
    offeredAt: string | null
    acceptedAt: string | null
    offerTimeoutSecs?: number
    joinTimeoutSecs?: number
}

export function QueuePositionWidget() {
    const [entries, setEntries] = useState<QueueStatus[]>([])
    const [offerCountdowns, setOfferCountdowns] = useState<Record<string, number>>({})
    const [joinCountdowns, setJoinCountdowns] = useState<Record<string, number>>({})

    const handleData = useCallback((data: Record<string, unknown>) => {
        setEntries((data.entries as QueueStatus[]) || [])
    }, [])

    const pollFn = useQueueStatusFetcher(null, handleData)

    // Subscribe to WebSocket events — refetch on any queue change
    // Initial data fetch is handled by the hook via fallback poll
    useQueueWS(
        useCallback((event) => {
            // When a server goes down, immediately remove entries for that server
            // so stale offer/accepted widgets disappear instantly
            if (event.type === "server:status" && event.data?.status) {
                const st = event.data.status as string
                if (st === "offline" || st === "restarting") {
                    setEntries((prev) => prev.filter((e) => e.serverId !== event.serverId))
                }
                // Don't poll — status is handled inline
                return
            }
            // Poll for user-specific entry data (position, offer status)
            // since the WS payload only has server-level counts
            pollFn()
        }, [pollFn]),
        pollFn,
        15000
    )

    // Update countdowns
    useEffect(() => {
        const interval = setInterval(() => {
            let hasExpiredCountdowns = false
            const newOfferCountdowns: Record<string, number> = {}
            const newJoinCountdowns: Record<string, number> = {}

            for (const entry of entries) {
                if (entry.status === "offered" && entry.offeredAt) {
                    const elapsed = Date.now() - new Date(entry.offeredAt).getTime()
                    const timeoutSecs = entry.offerTimeoutSecs ?? 60
                    const remaining = Math.max(0, timeoutSecs - Math.floor(elapsed / 1000))
                    newOfferCountdowns[entry.id] = remaining
                    if (remaining === 0) hasExpiredCountdowns = true
                }
                if (entry.status === "accepted" && entry.acceptedAt) {
                    const elapsed = Date.now() - new Date(entry.acceptedAt).getTime()
                    const timeoutSecs = entry.joinTimeoutSecs ?? 480
                    const remaining = Math.max(0, timeoutSecs - Math.floor(elapsed / 1000))
                    newJoinCountdowns[entry.id] = remaining
                    if (remaining === 0) hasExpiredCountdowns = true
                }
            }

            setOfferCountdowns(newOfferCountdowns)
            setJoinCountdowns(newJoinCountdowns)

            // If any countdown just hit 0, aggressively poll backend to get the updated status 
            // (e.g., getting removed from queue) instead of lingering on 0:00
            if (hasExpiredCountdowns) {
                pollFn()
            }
        }, 1000)

        return () => clearInterval(interval)
    }, [entries, pollFn])

    // Filter to only show relevant entries (waiting, offered, accepted)
    const activeEntries = entries.filter(
        (e) => e.status === "waiting" || e.status === "offered" || e.status === "accepted"
    )

    if (activeEntries.length === 0) return null

    const formatTime = (seconds: number) => {
        const mins = Math.floor(seconds / 60)
        const secs = seconds % 60
        return `${mins}:${secs.toString().padStart(2, "0")}`
    }

    return (
        <div className="fixed bottom-4 right-4 left-4 sm:left-auto sm:bottom-6 sm:right-6 z-90 flex flex-col gap-2">
            <AnimatePresence>
                {activeEntries.map((entry) => (
                    <motion.div
                        key={entry.id}
                        initial={{ opacity: 0, y: 20, scale: 0.95 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 20, scale: 0.95 }}
                        transition={{ duration: 0.2 }}
                    >
                        <Link href={`/dashboard/${entry.serverId}`}>
                            <div className="bg-chrome-950/90 backdrop-blur-xl border border-white/10 rounded-xl px-4 py-3 shadow-2xl cursor-pointer hover:border-brand-gold/20 transition-colors min-w-50 w-full sm:w-auto">
                                <p className="text-xs text-chrome-500 mb-1 truncate max-w-45">
                                    {entry.serverName}
                                </p>

                                {entry.status === "waiting" && (
                                    <div className="flex items-center gap-2">
                                        <span className="relative flex h-1.5 w-1.5">
                                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-brand-gold opacity-75" />
                                            <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-brand-gold-light" />
                                        </span>
                                        <span className="text-sm font-semibold text-white">
                                            {entry.position}/{entry.totalInQueue}
                                        </span>
                                        <span className="text-xs text-chrome-500">in queue</span>
                                    </div>
                                )}

                                {entry.status === "offered" && (
                                    <div className="flex items-center gap-2">
                                        <span className="relative flex h-1.5 w-1.5">
                                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75" />
                                            <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-green-400" />
                                        </span>
                                        <span className="text-sm font-semibold text-brand-gold">
                                            Slot ready
                                        </span>
                                        <span className="text-xs text-chrome-400 font-mono">
                                            {formatTime(offerCountdowns[entry.id] ?? (entry.offerTimeoutSecs ?? 60))}
                                        </span>
                                    </div>
                                )}

                                {entry.status === "accepted" && (
                                    <div className="flex items-center gap-2">
                                        <span className="relative flex h-1.5 w-1.5">
                                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75" />
                                            <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-green-400" />
                                        </span>
                                        <span className="text-sm font-semibold text-green-400">
                                            Join now
                                        </span>
                                        <span className="text-xs text-chrome-400 font-mono">
                                            {formatTime(joinCountdowns[entry.id] ?? (entry.joinTimeoutSecs ?? 480))}
                                        </span>
                                    </div>
                                )}
                            </div>
                        </Link>
                    </motion.div>
                ))}
            </AnimatePresence>
        </div>
    )
}
