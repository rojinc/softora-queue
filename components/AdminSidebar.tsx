"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { cn } from "@/lib/utils"
import { useState } from "react"

const adminNavItems = [
    { name: "Overview", href: "/admin", shortName: "OV", adminOnly: false },
    { name: "User Management", href: "/admin/users", shortName: "UM", adminOnly: false },
    { name: "Servers", href: "/admin/servers", shortName: "SV", adminOnly: true },
    { name: "Bans", href: "/admin/bans", shortName: "BN", adminOnly: false },
    { name: "Tickets", href: "/admin/tickets", shortName: "TK", adminOnly: false },
    { name: "Announcements", href: "/admin/announcements", shortName: "AN", adminOnly: false },
    { name: "Audit Logs", href: "/admin/audit", shortName: "AL", adminOnly: true },
]

export function AdminSidebar({ isAdmin = false }: { isAdmin?: boolean }) {
    const pathname = usePathname()
    const [isOpen, setIsOpen] = useState(true)

    const visibleItems = isAdmin ? adminNavItems : adminNavItems.filter(item => !item.adminOnly)

    return (
        <>
            {/* ── Mobile: horizontal scroll nav ── */}
            <div className="md:hidden w-full -mt-2 mb-4 overflow-x-auto scrollbar-hide">
                <div className="flex gap-1.5 min-w-max pb-1">
                    {visibleItems.map((item) => {
                        const isActive = pathname === item.href
                        return (
                            <Link
                                key={item.href}
                                href={item.href}
                                className={cn(
                                    "px-3.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap border",
                                    isActive
                                        ? "bg-black/40 text-brand-gold border-white/5"
                                        : "text-chrome-400 border-transparent hover:text-white hover:bg-white/5"
                                )}
                            >
                                {item.name}
                            </Link>
                        )
                    })}
                </div>
            </div>

            {/* ── Desktop: vertical sidebar ── */}
            <aside
                className={cn(
                    "hidden md:flex shrink-0 flex-col gap-6 transition-all duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] overflow-hidden relative",
                    isOpen ? "w-64" : "w-16"
                )}
            >
                <div className={cn("flex items-center min-h-10", isOpen ? "justify-between" : "justify-center")}>
                    <h2 className={cn(
                        "text-3xl font-bold tracking-tight text-white whitespace-nowrap transition-all duration-200 origin-left",
                        isOpen ? "opacity-100 scale-100" : "opacity-0 scale-75 w-0 hidden"
                    )}>
                        Admin
                    </h2>
                    <button
                        onClick={() => setIsOpen(!isOpen)}
                        className="shrink-0 w-8 h-8 flex items-center justify-center rounded border border-white/10 bg-black/20 text-chrome-400 hover:text-white hover:bg-white/5 transition-colors text-xs"
                        title={isOpen ? "Collapse Sidebar" : "Expand Sidebar"}
                    >
                        {isOpen ? "◀" : "▶"}
                    </button>
                </div>
                <nav className="flex flex-col gap-2">
                    {visibleItems.map((item) => {
                        const isActive = pathname === item.href

                        return (
                            <Link
                                key={item.href}
                                href={item.href}
                                title={!isOpen ? item.name : undefined}
                                className={cn(
                                    "flex items-center h-10.5 rounded-md text-sm font-medium transition-all duration-200 border border-transparent overflow-hidden whitespace-nowrap group",
                                    isActive
                                        ? "bg-black/40 text-brand-gold border-white/5 shadow-inner"
                                        : "text-chrome-400 hover:text-white hover:bg-white/5"
                                )}
                            >
                                {!isOpen && (
                                    <span className={cn(
                                        "shrink-0 w-16 flex justify-center text-[11px] font-bold tracking-widest transition-opacity duration-200",
                                        isActive ? "text-brand-gold opacity-100" : "opacity-60 group-hover:opacity-100"
                                    )}>
                                        {item.shortName}
                                    </span>
                                )}
                                {isOpen && (
                                    <span className="px-4 w-full">
                                        {item.name}
                                    </span>
                                )}
                            </Link>
                        )
                    })}
                </nav>
            </aside>
        </>
    )
}
