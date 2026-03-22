"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { motion, AnimatePresence } from "framer-motion"
import { cn } from "@/lib/utils"
import { UserNavDropdown } from "./UserNavDropdown"

const navItems = [
    { name: "Dashboard", href: "/dashboard" },
    { name: "Server Status", href: "/server-status" },
    { name: "Tickets", href: "/tickets" },
]

interface PillNavProps {
    user?: {
        name?: string | null
        email?: string | null
        image?: string | null
        isAdmin?: boolean
        isModerator?: boolean
    }
}

export function PillNav({ user }: PillNavProps) {
    const pathname = usePathname()
    const [mobileOpen, setMobileOpen] = React.useState(false)

    // Dynamically inject the Admin route if they have permissions
    const visibleNavItems = [...navItems]
    if (user?.isAdmin || user?.isModerator) {
        visibleNavItems.push({ name: "Admin", href: "/admin" })
    }

    // Close mobile menu on route change
    React.useEffect(() => { setMobileOpen(false) }, [pathname])

    return (
        <>
            {/* ── Desktop pill nav (hidden on small screens) ── */}
            <nav className="fixed top-8 left-1/2 -translate-x-1/2 z-100 hidden md:block">
                <div className="flex items-center gap-1.5 rounded-full bg-chrome-950/80 backdrop-blur-xl border border-white/5 p-2 shadow-2xl transition-all duration-300">
                    {visibleNavItems.map((item) => {
                        const isActive = pathname === item.href || (item.href !== "/dashboard" && pathname.startsWith(item.href + "/"))
                        return (
                            <Link
                                key={item.href}
                                href={item.href}
                                className={cn(
                                    "relative flex h-12 items-center justify-center rounded-full px-8 text-base font-medium transition-colors tracking-wide",
                                    isActive ? "text-brand-gold drop-shadow-[0_0_8px_rgba(223,166,42,0.4)]" : "text-chrome-400 hover:text-brand-gold-light"
                                )}
                            >
                                {isActive && (
                                    <motion.div
                                        layoutId="pill-nav-active"
                                        className="absolute inset-0 rounded-full bg-linear-to-r from-brand-red/40 to-brand-red-dark/60 -z-10 shadow-[inset_0_1px_0_rgba(223,166,42,0.15)] border border-brand-gold/20"
                                        initial={false}
                                        transition={{
                                            type: "spring",
                                            stiffness: 400,
                                            damping: 30,
                                        }}
                                    />
                                )}
                                <span className="relative z-10">{item.name}</span>
                            </Link>
                        )
                    })}

                    {/* Vertical Divider */}
                    {user && (
                        <div className="h-6 w-px bg-white/10 mx-1 rounded-full" />
                    )}

                    {/* User Dropdown */}
                    {user && <UserNavDropdown user={user} />}
                </div>
            </nav>

            {/* ── Mobile top bar (visible on small screens) ── */}
            <nav className="fixed top-0 left-0 right-0 z-100 md:hidden">
                <div className="flex items-center justify-between bg-chrome-950/90 backdrop-blur-xl border-b border-white/5 px-4 py-3">
                    <span className="text-sm font-semibold text-white tracking-wide">Server Portal</span>
                    <div className="flex items-center gap-2">
                        {user && <UserNavDropdown user={user} />}
                        <button
                            onClick={() => setMobileOpen(!mobileOpen)}
                            className="w-9 h-9 flex items-center justify-center rounded-lg border border-white/10 text-chrome-400 hover:text-white hover:bg-white/5 transition-colors"
                            aria-label="Toggle menu"
                        >
                            {mobileOpen ? (
                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
                            ) : (
                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="4" y1="6" x2="20" y2="6" /><line x1="4" y1="12" x2="20" y2="12" /><line x1="4" y1="18" x2="20" y2="18" /></svg>
                            )}
                        </button>
                    </div>
                </div>

                <AnimatePresence>
                    {mobileOpen && (
                        <motion.div
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: "auto", opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            transition={{ duration: 0.2 }}
                            className="overflow-hidden bg-chrome-950/95 backdrop-blur-xl border-b border-white/5"
                        >
                            <div className="flex flex-col p-2 gap-1">
                                {visibleNavItems.map((item) => {
                                    const isActive = pathname === item.href || (item.href !== "/dashboard" && pathname.startsWith(item.href + "/"))
                                    return (
                                        <Link
                                            key={item.href}
                                            href={item.href}
                                            className={cn(
                                                "block px-4 py-3 rounded-lg text-sm font-medium transition-colors",
                                                isActive
                                                    ? "bg-brand-red/30 text-brand-gold border border-brand-gold/20"
                                                    : "text-chrome-400 hover:text-white hover:bg-white/5"
                                            )}
                                        >
                                            {item.name}
                                        </Link>
                                    )
                                })}
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>
            </nav>
        </>
    )
}
