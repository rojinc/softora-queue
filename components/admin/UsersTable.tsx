"use client"

import { useState, useEffect, useCallback, useRef } from "react"
import type { User } from "@prisma/client"
import { useRouter } from "next/navigation"
import Image from "next/image"
import { getUsers } from "@/app/(authenticated)/admin/actions"

interface UsersTableProps {
    initialUsers: User[]
    initialTotal: number
    pageSize: number
}

export function UsersTable({ initialUsers, initialTotal, pageSize }: UsersTableProps) {
    const router = useRouter()
    const [users, setUsers] = useState<User[]>(initialUsers)
    const [total, setTotal] = useState(initialTotal)
    const [page, setPage] = useState(1)
    const [search, setSearch] = useState("")
    const [debouncedSearch, setDebouncedSearch] = useState("")
    const [loading, setLoading] = useState(false)
    const initialRenderRef = useRef(true)

    // Debounce search input (trimmed to match server-side behavior)
    useEffect(() => {
        const timer = setTimeout(() => {
            setDebouncedSearch(search.trim())
            setPage(1)
        }, 300)
        return () => clearTimeout(timer)
    }, [search])

    // Fetch users when page or debounced search changes
    const fetchUsers = useCallback(async () => {
        setLoading(true)
        try {
            const result = await getUsers(page, pageSize, debouncedSearch)
            setUsers(result.users)
            setTotal(result.total)

            // Clamp page if total shrinks below current page range
            const newTotalPages = Math.max(1, Math.ceil(result.total / pageSize))
            if (page > newTotalPages) {
                setPage(newTotalPages)
            }
        } catch (e) {
            console.error("Failed to fetch users", e)
        } finally {
            setLoading(false)
        }
    }, [page, pageSize, debouncedSearch])

    useEffect(() => {
        // Skip the initial fetch since we already have server-rendered data
        if (initialRenderRef.current) {
            initialRenderRef.current = false
            return
        }
        fetchUsers()
    }, [fetchUsers])

    const totalPages = Math.max(1, Math.ceil(total / pageSize))

    return (
        <div className="flex flex-col w-full">
            <div className="p-4 border-b border-brand-gold/20 bg-black/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <input
                    type="text"
                    placeholder="Search by name, email, Discord ID, or Steam Hex..."
                    className="w-full max-w-md bg-white/5 border border-white/10 rounded px-3 py-2 text-sm text-chrome-200 focus:outline-none focus:border-brand-gold/50 placeholder:text-chrome-600 transition-colors"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                />
                <div className="text-sm text-chrome-500 shrink-0">
                    {total} {total === 1 ? "user" : "users"}{debouncedSearch && " found"}
                </div>
            </div>

            <div className="overflow-x-auto">
                <table className="w-full text-sm text-left text-chrome-300">
                    <thead className="text-xs uppercase bg-black/40 text-chrome-500 border-b border-brand-gold/20">
                        <tr>
                            <th className="px-4 sm:px-6 py-4 font-medium tracking-wider">Player</th>
                            <th className="px-4 sm:px-6 py-4 font-medium tracking-wider hidden lg:table-cell">Discord ID</th>
                            <th className="px-4 sm:px-6 py-4 font-medium tracking-wider hidden lg:table-cell">Steam Hex</th>
                            <th className="px-4 sm:px-6 py-4 font-medium tracking-wider">Role</th>
                            <th className="px-4 sm:px-6 py-4 font-medium tracking-wider hidden sm:table-cell">Joined</th>
                        </tr>
                    </thead>
                    <tbody className={loading ? "opacity-50 pointer-events-none" : ""}>
                        {users.map((user) => (
                            <tr
                                key={user.id}
                                onClick={() => router.push(`/admin/users/${user.id}`)}
                                className="border-b border-white/5 bg-transparent hover:bg-white/10 transition-colors cursor-pointer group"
                            >
                                <td className="px-4 sm:px-6 py-4 font-medium text-white flex items-center gap-3">
                                    {user.image ? (
                                        <Image src={user.image} alt="Avatar" width={32} height={32} className="w-8 h-8 rounded-full border border-white/10 shrink-0" />
                                    ) : (
                                        <div className="w-8 h-8 rounded-full border border-white/10 bg-white/10 flex items-center justify-center text-xs shrink-0">
                                            {user.name?.charAt(0) || "?"}
                                        </div>
                                    )}
                                    <div className="flex flex-col min-w-0">
                                        <span className="group-hover:text-brand-gold transition-colors truncate">{user.name || "Unknown"}</span>
                                        {user.email && <span className="text-xs text-chrome-500 font-normal truncate">{user.email}</span>}
                                    </div>
                                </td>
                                <td className="px-4 sm:px-6 py-4 font-mono text-chrome-400 hidden lg:table-cell">
                                    {user.discordId || "N/A"}
                                </td>
                                <td className="px-4 sm:px-6 py-4 font-mono text-chrome-400 hidden lg:table-cell">
                                    {user.steamHex || "N/A"}
                                </td>
                                <td className="px-4 sm:px-6 py-4">
                                    {user.isAdmin ? (
                                        <span className="px-2 py-1 bg-brand-gold/10 text-brand-gold text-xs font-semibold rounded border border-brand-gold/30">Admin</span>
                                    ) : user.isModerator ? (
                                        <span className="px-2 py-1 bg-blue-500/10 text-blue-400 text-xs font-semibold rounded border border-blue-500/30">Moderator</span>
                                    ) : (
                                        <span className="px-2 py-1 bg-white/5 text-chrome-400 text-xs rounded border border-white/10">Player</span>
                                    )}
                                </td>
                                <td className="px-4 sm:px-6 py-4 text-chrome-400 hidden sm:table-cell">
                                    {new Date(user.createdAt).toLocaleDateString()}
                                </td>
                            </tr>
                        ))}
                        {users.length === 0 && !loading && (
                            <tr>
                                <td colSpan={5} className="px-6 py-12 text-center text-chrome-500 italic">
                                    No users found matching your search.
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>

            {/* Pagination */}
            {total > 0 && (
                <div className="flex flex-col sm:flex-row items-center justify-between p-4 border-t border-brand-gold/20 bg-black/20 gap-4">
                    <div className="text-sm text-chrome-500">
                        Showing {((page - 1) * pageSize) + 1} to {Math.min(page * pageSize, total)} of {total} users
                    </div>
                    <div className="flex items-center gap-2">
                        <button
                            onClick={() => setPage(p => Math.max(1, p - 1))}
                            disabled={page === 1 || loading}
                            className="px-3 py-1.5 text-sm font-medium border border-white/10 rounded hover:bg-white/5 disabled:opacity-30 disabled:hover:bg-transparent transition-colors text-chrome-300"
                        >
                            Previous
                        </button>
                        <div className="text-sm font-medium text-white px-3">
                            Page {page} of {totalPages}
                        </div>
                        <button
                            onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                            disabled={page >= totalPages || loading}
                            className="px-3 py-1.5 text-sm font-medium border border-white/10 rounded hover:bg-white/5 disabled:opacity-30 disabled:hover:bg-transparent transition-colors text-chrome-300"
                        >
                            Next
                        </button>
                    </div>
                </div>
            )}
        </div>
    )
}
