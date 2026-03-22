"use client"

import { useState, useTransition } from "react"
import { motion, AnimatePresence } from "framer-motion"
import { dismissAnnouncement } from "./announcement-actions"

const TYPE_STYLES: Record<string, { border: string; bg: string; accent: string; label: string }> = {
    info: {
        border: "border-blue-500/20",
        bg: "bg-blue-500/5",
        accent: "text-blue-400",
        label: "INFO",
    },
    warning: {
        border: "border-amber-500/20",
        bg: "bg-amber-500/5",
        accent: "text-amber-400",
        label: "WARNING",
    },
    maintenance: {
        border: "border-orange-500/20",
        bg: "bg-orange-500/5",
        accent: "text-orange-400",
        label: "MAINTENANCE",
    },
    update: {
        border: "border-emerald-500/20",
        bg: "bg-emerald-500/5",
        accent: "text-emerald-400",
        label: "UPDATE",
    },
    critical: {
        border: "border-red-500/30",
        bg: "bg-red-500/5",
        accent: "text-red-400",
        label: "CRITICAL",
    },
}

interface AnnouncementData {
    id: string
    title: string
    message: string
    type: string
    createdAt: string
}

export function AnnouncementBanners({ announcements }: { announcements: AnnouncementData[] }) {
    const [dismissed, setDismissed] = useState<Set<string>>(new Set())
    const [isPending, startTransition] = useTransition()

    const handleDismiss = (id: string) => {
        setDismissed((prev) => new Set(prev).add(id))
        startTransition(async () => {
            try {
                await dismissAnnouncement(id)
            } catch {
                // silently fail - already hidden from UI
            }
        })
    }

    const visible = announcements.filter((a) => !dismissed.has(a.id))

    if (visible.length === 0) return null

    return (
        <div className="flex flex-col gap-3 mb-6">
            <AnimatePresence mode="popLayout">
                {visible.map((a) => {
                    const style = TYPE_STYLES[a.type] || TYPE_STYLES.info

                    return (
                        <motion.div
                            key={a.id}
                            layout
                            initial={{ opacity: 0, y: -8 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, x: 40, transition: { duration: 0.2 } }}
                            className={`relative border rounded-lg px-4 py-3 ${style.border} ${style.bg}`}
                        >
                            {/* Dismiss button */}
                            <button
                                onClick={() => handleDismiss(a.id)}
                                disabled={isPending}
                                className="absolute top-3 right-3 p-1 rounded hover:bg-white/10 text-chrome-500 hover:text-white transition-colors disabled:opacity-50"
                                aria-label="Dismiss announcement"
                            >
                                <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                                    <path d="M2 2l10 10M12 2L2 12" />
                                </svg>
                            </button>

                            {/* Type label on top */}
                            <span className={`text-[10px] uppercase tracking-widest font-bold ${style.accent} mb-1.5 block`}>
                                {style.label}
                            </span>

                            {/* Title */}
                            <h4 className="text-sm font-semibold text-white pr-6">{a.title}</h4>

                            {/* Message */}
                            <p className="text-sm text-chrome-400 leading-relaxed mt-1">{a.message}</p>
                        </motion.div>
                    )
                })}
            </AnimatePresence>
        </div>
    )
}
