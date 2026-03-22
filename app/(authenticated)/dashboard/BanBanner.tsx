"use client"

import { useState, useEffect, useMemo } from "react"
import { motion } from "framer-motion"

interface BanBannerProps {
    ban: {
        id: string
        reason: string | null
        expiresAt: string | null
        createdAt: string
    }
}

export function BanBanner({ ban }: BanBannerProps) {
    const isPermanent = !ban.expiresAt
    const expiresDate = useMemo(() => ban.expiresAt ? new Date(ban.expiresAt) : null, [ban.expiresAt])

    const [remaining, setRemaining] = useState<string | null>(null)
    const [isExpired, setIsExpired] = useState(false)

    useEffect(() => {
        function tick() {
            if (!expiresDate) return
            const diff = expiresDate.getTime() - Date.now()
            if (diff <= 0) {
                setIsExpired(true)
                setRemaining(null)
            } else {
                setRemaining(formatTimeRemaining(diff))
            }
        }
        tick()
        const interval = setInterval(tick, 60_000)
        return () => clearInterval(interval)
    }, [expiresDate])

    if (isExpired) return null

    return (
        <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, ease: [0.23, 1, 0.32, 1] }}
            className="mb-4 rounded-lg border border-red-500/30 bg-red-500/5 p-4"
        >
            <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold tracking-widest uppercase text-red-400/80">
                        {isPermanent ? "PERMANENT BAN" : "TEMPORARY BAN"}
                    </span>
                    {remaining && (
                        <span className="text-xs text-red-400/60">
                            Expires in {remaining}
                        </span>
                    )}
                </div>

                <h3 className="text-sm font-semibold text-red-400">
                    Your account has been suspended
                </h3>

                {ban.reason && (
                    <p className="text-sm text-red-300/70 leading-relaxed">
                        Reason: {ban.reason}
                    </p>
                )}

                <p className="text-xs text-red-400/50 mt-1">
                    You cannot join any server queues while banned.
                    {isPermanent
                        ? " This ban is permanent."
                        : ` This ban expires on ${expiresDate!.toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" })}.`}
                </p>
            </div>
        </motion.div>
    )
}

function formatTimeRemaining(ms: number): string {
    if (ms <= 0) return "expired"
    const days = Math.floor(ms / (1000 * 60 * 60 * 24))
    const hours = Math.floor((ms % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60))
    const minutes = Math.floor((ms % (1000 * 60 * 60)) / (1000 * 60))

    if (days > 0) return `${days}d ${hours}h`
    if (hours > 0) return `${hours}h ${minutes}m`
    return `${minutes}m`
}
