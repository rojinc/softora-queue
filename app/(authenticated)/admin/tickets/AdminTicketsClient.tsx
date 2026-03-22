"use client"

import { useState, useTransition, useEffect } from "react"
import { useRouter } from "next/navigation"
import Image from "next/image"
import Link from "next/link"
import { Dialog } from "@/components/ui/Dialog"
import { MetallicButton } from "@/components/MetallicButton"
import { RichTextEditor } from "@/components/ui/RichTextEditor"
import { cn } from "@/lib/utils"
import {
    createTicket,
    getAllTickets,
    getAllSupportTypes,
    createSupportType,
    updateSupportType,
    deleteSupportType,
    searchUsers,
} from "../../tickets/actions"

interface SupportType {
    id: string
    name: string
    description: string | null
    active: boolean
    sortOrder: number
    _count: { tickets: number }
}

interface Admin {
    id: string
    name: string | null
    image: string | null
}

interface Ticket {
    id: string
    subject: string
    status: string
    priority: string
    createdAt: string
    updatedAt: string
    supportType: { name: string }
    createdBy: { id: string; name: string | null; image: string | null }
    assignedTo: { name: string | null; image: string | null } | null
    _count: { messages: number }
}

interface Stats {
    total: number
    open: number
    inProgress: number
    awaitingReply: number
    resolved: number
    closed: number
}

const STATUS_META: Record<string, { label: string; classes: string }> = {
    open: { label: "Open", classes: "bg-blue-500/10 text-blue-400 border-blue-500/30" },
    in_progress: { label: "In Progress", classes: "bg-amber-500/10 text-amber-400 border-amber-500/30" },
    awaiting_reply: { label: "Awaiting Reply", classes: "bg-purple-500/10 text-purple-400 border-purple-500/30" },
    resolved: { label: "Resolved", classes: "bg-emerald-500/10 text-emerald-400 border-emerald-500/30" },
    closed: { label: "Closed", classes: "bg-chrome-500/10 text-chrome-400 border-chrome-500/30" },
}

const PRIORITY_META: Record<string, { label: string; classes: string }> = {
    low: { label: "Low", classes: "text-chrome-400" },
    normal: { label: "Normal", classes: "text-white" },
    high: { label: "High", classes: "text-amber-400" },
    urgent: { label: "Urgent", classes: "text-red-400" },
}

function formatRelative(dateStr: string) {
    const diff = Date.now() - new Date(dateStr).getTime()
    const mins = Math.floor(diff / 60000)
    if (mins < 1) return "Just now"
    if (mins < 60) return `${mins}m ago`
    const hours = Math.floor(mins / 60)
    if (hours < 24) return `${hours}h ago`
    const days = Math.floor(hours / 24)
    if (days < 30) return `${days}d ago`
    return new Date(dateStr).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
    })
}

export function AdminTicketsClient({
    initialTickets,
    initialTotal,
    stats,
    supportTypes: initialSupportTypes,
    admins,
    pageSize,
}: {
    initialTickets: Ticket[]
    initialTotal: number
    stats: Stats
    supportTypes: SupportType[]
    admins: Admin[]
    pageSize: number
}) {
    const router = useRouter()
    const [isPending, startTransition] = useTransition()

    // Tickets state
    const [tickets, setTickets] = useState(initialTickets)
    const [total, setTotal] = useState(initialTotal)
    const [page, setPage] = useState(1)
    const [filter, setFilter] = useState("all")
    const totalPages = Math.ceil(total / pageSize)

    // Support types state
    const [supportTypes, setSupportTypes] = useState(initialSupportTypes)
    const [showSupportTypes, setShowSupportTypes] = useState(false)
    const [stName, setStName] = useState("")
    const [stDescription, setStDescription] = useState("")
    const [stError, setStError] = useState<string | null>(null)
    const [editingSt, setEditingSt] = useState<SupportType | null>(null)

    // Keep supportTypes in sync when server re-renders with new props
    useEffect(() => {
        setSupportTypes(initialSupportTypes)
    }, [initialSupportTypes])

    // Refetch support types from server after mutations
    async function refreshSupportTypes() {
        try {
            const fresh = await getAllSupportTypes()
            setSupportTypes(JSON.parse(JSON.stringify(fresh)) as SupportType[])
        } catch {
            // fallback to router refresh
            router.refresh()
        }
    }

    // Create ticket for user
    const [showCreateForUser, setShowCreateForUser] = useState(false)
    const [userSearch, setUserSearch] = useState("")
    const [userResults, setUserResults] = useState<{ id: string; name: string | null; image: string | null }[]>([])
    const [selectedUser, setSelectedUser] = useState<{ id: string; name: string | null } | null>(null)
    const [cfSubject, setCfSubject] = useState("")
    const [cfSupportTypeId, setCfSupportTypeId] = useState("")
    const [cfPriority, setCfPriority] = useState("normal")
    const [cfMessage, setCfMessage] = useState("")
    const [cfError, setCfError] = useState<string | null>(null)

    function loadPage(newPage: number, newFilter?: string) {
        const f = newFilter ?? filter
        startTransition(async () => {
            const res = await getAllTickets(newPage, pageSize, f)
            setTickets(res.tickets.map((t: Record<string, unknown>) => ({
                ...t,
                createdAt: (t.createdAt as Date).toISOString?.() ?? t.createdAt,
                updatedAt: (t.updatedAt as Date).toISOString?.() ?? t.updatedAt,
            })) as Ticket[])
            setTotal(res.total)
            setPage(newPage)
            if (newFilter) setFilter(newFilter)
        })
    }

    function handleFilterChange(f: string) {
        setPage(1)
        loadPage(1, f)
    }

    // Support type management
    function handleCreateSupportType() {
        if (!stName.trim()) { setStError("Name is required"); return }
        setStError(null)
        startTransition(async () => {
            try {
                await createSupportType({ name: stName, description: stDescription })
                setStName("")
                setStDescription("")
                await refreshSupportTypes()
            } catch (err) {
                setStError(err instanceof Error ? err.message : "Failed to create")
            }
        })
    }

    function handleUpdateSupportType() {
        if (!editingSt) return
        setStError(null)
        startTransition(async () => {
            try {
                await updateSupportType(editingSt.id, {
                    name: stName,
                    description: stDescription,
                    active: editingSt.active,
                })
                setEditingSt(null)
                setStName("")
                setStDescription("")
                await refreshSupportTypes()
            } catch (err) {
                setStError(err instanceof Error ? err.message : "Failed to update")
            }
        })
    }

    function handleToggleSupportType(st: SupportType) {
        startTransition(async () => {
            try {
                await updateSupportType(st.id, { active: !st.active })
                await refreshSupportTypes()
            } catch (err) {
                setStError(err instanceof Error ? err.message : "Failed to toggle")
            }
        })
    }

    function handleDeleteSupportType(st: SupportType) {
        startTransition(async () => {
            try {
                await deleteSupportType(st.id)
                await refreshSupportTypes()
            } catch (err) {
                setStError(err instanceof Error ? err.message : "Failed to delete")
            }
        })
    }

    // User search for create-for-user
    function handleUserSearch(q: string) {
        setUserSearch(q)
        if (q.trim().length < 2) { setUserResults([]); return }
        startTransition(async () => {
            const results = await searchUsers(q)
            setUserResults(results)
        })
    }

    function handleCreateForUser() {
        if (!selectedUser || !cfSubject.trim() || !cfSupportTypeId || !cfMessage.trim()) {
            setCfError("All fields are required")
            return
        }
        setCfError(null)
        startTransition(async () => {
            try {
                const ticketId = await createTicket({
                    subject: cfSubject,
                    supportTypeId: cfSupportTypeId,
                    priority: cfPriority,
                    message: cfMessage,
                    targetUserId: selectedUser.id,
                })
                setShowCreateForUser(false)
                router.push(`/admin/tickets/${ticketId}`)
            } catch (err) {
                setCfError(err instanceof Error ? err.message : "Failed to create")
            }
        })
    }

    const filterTabs = [
        { key: "all", label: "All", count: stats.total },
        { key: "needs_response", label: "Needs Response", count: stats.open + stats.inProgress },
        { key: "open", label: "Open", count: stats.open },
        { key: "in_progress", label: "In Progress", count: stats.inProgress },
        { key: "awaiting_reply", label: "Awaiting Reply", count: stats.awaitingReply },
        { key: "resolved", label: "Resolved", count: stats.resolved },
        { key: "closed", label: "Closed", count: stats.closed },
    ]

    return (
        <>
            {/* Stats */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                <div className="bg-black/30 border border-white/10 rounded-lg p-4">
                    <p className="text-xs text-chrome-500 uppercase tracking-wider font-semibold mb-1">Total</p>
                    <p className="text-2xl font-bold text-white">{stats.total}</p>
                </div>
                <div className="bg-black/30 border border-white/10 rounded-lg p-4">
                    <p className="text-xs text-chrome-500 uppercase tracking-wider font-semibold mb-1">Open</p>
                    <p className="text-2xl font-bold text-blue-400">{stats.open}</p>
                </div>
                <div className="bg-black/30 border border-white/10 rounded-lg p-4">
                    <p className="text-xs text-chrome-500 uppercase tracking-wider font-semibold mb-1">In Progress</p>
                    <p className="text-2xl font-bold text-amber-400">{stats.inProgress}</p>
                </div>
                <div className="bg-black/30 border border-white/10 rounded-lg p-4">
                    <p className="text-xs text-chrome-500 uppercase tracking-wider font-semibold mb-1">Awaiting Reply</p>
                    <p className="text-2xl font-bold text-purple-400">{stats.awaitingReply}</p>
                </div>
                <div className="bg-black/30 border border-white/10 rounded-lg p-4">
                    <p className="text-xs text-chrome-500 uppercase tracking-wider font-semibold mb-1">Resolved</p>
                    <p className="text-2xl font-bold text-emerald-400">{stats.resolved}</p>
                </div>
                <div className="bg-black/30 border border-white/10 rounded-lg p-4">
                    <p className="text-xs text-chrome-500 uppercase tracking-wider font-semibold mb-1">Closed</p>
                    <p className="text-2xl font-bold text-chrome-400">{stats.closed}</p>
                </div>
            </div>

            {/* Toolbar */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <select
                    value={filter}
                    onChange={(e) => handleFilterChange(e.target.value)}
                    className="bg-black/30 border border-white/10 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-brand-gold/30 transition-colors"
                >
                    {filterTabs.map((tab) => (
                        <option key={tab.key} value={tab.key}>
                            {tab.label}{tab.count > 0 ? ` (${tab.count})` : ""}
                        </option>
                    ))}
                </select>
                <div className="flex gap-2">
                    <MetallicButton variant="ghost" size="sm" onClick={() => setShowSupportTypes(true)}>
                        Categories
                    </MetallicButton>
                    <MetallicButton size="sm" onClick={() => {
                        setSelectedUser(null)
                        setUserSearch("")
                        setUserResults([])
                        setCfSubject("")
                        setCfSupportTypeId("")
                        setCfPriority("normal")
                        setCfMessage("")
                        setCfError(null)
                        setShowCreateForUser(true)
                    }}>
                        Create for User
                    </MetallicButton>
                </div>
            </div>

            {/* Ticket list */}
            <div className="bg-black/30 border border-brand-gold/20 rounded-lg overflow-hidden">
                {tickets.length === 0 ? (
                    <div className="text-center py-16 text-chrome-500">
                        <p className="text-lg font-medium mb-1">No tickets found</p>
                        <p className="text-sm">No tickets match this filter.</p>
                    </div>
                ) : (
                    <div className="divide-y divide-white/5">
                        {tickets.map((ticket) => {
                            const statusMeta = STATUS_META[ticket.status] || STATUS_META.open
                            const priorityMeta = PRIORITY_META[ticket.priority] || PRIORITY_META.normal
                            return (
                                <Link
                                    key={ticket.id}
                                    href={`/admin/tickets/${ticket.id}`}
                                    className="flex items-center gap-4 px-5 py-4 hover:bg-white/[0.02] transition-colors group"
                                >
                                    {/* User avatar */}
                                    <div className="shrink-0">
                                        {ticket.createdBy.image ? (
                                            <Image
                                                src={ticket.createdBy.image}
                                                alt=""
                                                width={32}
                                                height={32}
                                                className="rounded-full"
                                            />
                                        ) : (
                                            <div className="w-8 h-8 rounded-full bg-chrome-800 flex items-center justify-center text-xs font-bold text-chrome-400">
                                                {ticket.createdBy.name?.charAt(0)?.toUpperCase() || "?"}
                                            </div>
                                        )}
                                    </div>

                                    {/* Content */}
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-2 mb-0.5">
                                            <span className={cn(
                                                "inline-flex px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider border",
                                                statusMeta.classes
                                            )}>
                                                {statusMeta.label}
                                            </span>
                                            <span className={cn("text-[10px] font-semibold uppercase tracking-wider", priorityMeta.classes)}>
                                                {priorityMeta.label}
                                            </span>
                                        </div>
                                        <h3 className="text-sm font-medium text-white truncate group-hover:text-brand-gold-light transition-colors">
                                            {ticket.subject}
                                        </h3>
                                        <div className="flex items-center gap-3 mt-0.5 text-xs text-chrome-500">
                                            <span>{ticket.createdBy.name || "Unknown"}</span>
                                            <span>{ticket.supportType.name}</span>
                                            <span>{ticket._count.messages} msg</span>
                                        </div>
                                    </div>

                                    {/* Right side */}
                                    <div className="text-right shrink-0">
                                        <p className="text-xs text-chrome-500">{formatRelative(ticket.updatedAt)}</p>
                                        {ticket.assignedTo?.name && (
                                            <p className="text-xs text-chrome-600 mt-0.5">{ticket.assignedTo.name}</p>
                                        )}
                                    </div>
                                </Link>
                            )
                        })}
                    </div>
                )}

                {/* Pagination */}
                {totalPages > 1 && (
                    <div className="flex items-center justify-between border-t border-white/5 px-5 py-3">
                        <span className="text-xs text-chrome-500">
                            {total} ticket{total !== 1 ? "s" : ""}
                        </span>
                        <div className="flex gap-1.5">
                            <button
                                onClick={() => loadPage(page - 1)}
                                disabled={page <= 1 || isPending}
                                className="px-3 py-1 text-xs rounded border border-white/10 text-chrome-400 hover:text-white hover:bg-white/5 disabled:opacity-30 disabled:pointer-events-none transition-colors"
                            >
                                Prev
                            </button>
                            <span className="px-3 py-1 text-xs text-chrome-500">
                                {page} / {totalPages}
                            </span>
                            <button
                                onClick={() => loadPage(page + 1)}
                                disabled={page >= totalPages || isPending}
                                className="px-3 py-1 text-xs rounded border border-white/10 text-chrome-400 hover:text-white hover:bg-white/5 disabled:opacity-30 disabled:pointer-events-none transition-colors"
                            >
                                Next
                            </button>
                        </div>
                    </div>
                )}
            </div>

            {/* Support Types Dialog */}
            <Dialog
                isOpen={showSupportTypes}
                onClose={() => { setShowSupportTypes(false); setEditingSt(null); setStName(""); setStDescription(""); setStError(null) }}
                title="Support Categories"
                description="Manage the categories users can select when creating tickets."
            >
                <div className="flex flex-col gap-4">
                    {/* Add / Edit form */}
                    <div className="flex flex-col gap-3">
                        <input
                            type="text"
                            value={stName}
                            onChange={(e) => setStName(e.target.value)}
                            placeholder="Category name"
                            className="w-full bg-black/30 border border-white/10 rounded-lg px-4 py-2.5 text-sm text-white placeholder:text-chrome-600 outline-none focus:border-brand-gold/30 transition-colors"
                            maxLength={100}
                        />
                        <input
                            type="text"
                            value={stDescription}
                            onChange={(e) => setStDescription(e.target.value)}
                            placeholder="Description (optional)"
                            className="w-full bg-black/30 border border-white/10 rounded-lg px-4 py-2.5 text-sm text-white placeholder:text-chrome-600 outline-none focus:border-brand-gold/30 transition-colors"
                            maxLength={200}
                        />
                        <MetallicButton
                            size="sm"
                            onClick={editingSt ? handleUpdateSupportType : handleCreateSupportType}
                            disabled={isPending}
                        >
                            {isPending ? "Saving..." : editingSt ? "Update" : "Add Category"}
                        </MetallicButton>
                        {editingSt && (
                            <button
                                onClick={() => { setEditingSt(null); setStName(""); setStDescription("") }}
                                className="text-xs text-chrome-400 hover:text-white transition-colors"
                            >
                                Cancel edit
                            </button>
                        )}
                        {stError && <p className="text-xs text-red-400">{stError}</p>}
                    </div>

                    {/* List */}
                    <div className="flex flex-col gap-1.5">
                        {supportTypes.map((st) => (
                            <div
                                key={st.id}
                                className={cn(
                                    "flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg border",
                                    st.active
                                        ? "bg-black/20 border-white/5"
                                        : "bg-black/10 border-white/[0.02] opacity-50"
                                )}
                            >
                                <div className="flex-1 min-w-0">
                                    <p className="text-sm font-medium text-white truncate">{st.name}</p>
                                    {st.description && (
                                        <p className="text-xs text-chrome-500 truncate">{st.description}</p>
                                    )}
                                    <p className="text-[10px] text-chrome-600 mt-0.5">{st._count.tickets} ticket{st._count.tickets !== 1 ? "s" : ""}</p>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                    <button
                                        onClick={() => {
                                            setEditingSt(st)
                                            setStName(st.name)
                                            setStDescription(st.description || "")
                                        }}
                                        className="px-2 py-1 text-[10px] font-medium rounded border border-white/10 text-chrome-400 hover:text-white hover:bg-white/5 transition-colors"
                                    >
                                        Edit
                                    </button>
                                    <button
                                        onClick={() => handleToggleSupportType(st)}
                                        disabled={isPending}
                                        className="px-2 py-1 text-[10px] font-medium rounded border border-white/10 text-chrome-400 hover:text-white hover:bg-white/5 transition-colors"
                                    >
                                        {st.active ? "Disable" : "Enable"}
                                    </button>
                                    {st._count.tickets === 0 && (
                                        <button
                                            onClick={() => handleDeleteSupportType(st)}
                                            disabled={isPending}
                                            className="px-2 py-1 text-[10px] font-medium rounded border border-red-500/20 text-red-400 hover:bg-red-500/10 transition-colors"
                                        >
                                            Delete
                                        </button>
                                    )}
                                </div>
                            </div>
                        ))}
                        {supportTypes.length === 0 && (
                            <p className="text-center py-4 text-sm text-chrome-500">No categories yet. Add one above.</p>
                        )}
                    </div>
                </div>
            </Dialog>

            {/* Create Ticket for User Dialog */}
            <Dialog
                isOpen={showCreateForUser}
                onClose={() => setShowCreateForUser(false)}
                title="Create Ticket for User"
                description="Create a support ticket on behalf of a user."
                footer={
                    <>
                        <MetallicButton variant="ghost" size="sm" onClick={() => setShowCreateForUser(false)}>
                            Cancel
                        </MetallicButton>
                        <MetallicButton size="sm" onClick={handleCreateForUser} disabled={isPending}>
                            {isPending ? "Creating..." : "Create Ticket"}
                        </MetallicButton>
                    </>
                }
            >
                <div className="flex flex-col gap-4">
                    {/* User search */}
                    <div>
                        <label className="block text-xs font-semibold text-chrome-400 uppercase tracking-wider mb-2">
                            User
                        </label>
                        {selectedUser ? (
                            <div className="flex items-center gap-2 bg-black/30 border border-white/10 rounded-lg px-4 py-2.5">
                                <span className="text-sm text-white flex-1">{selectedUser.name || "Unknown"}</span>
                                <button
                                    onClick={() => { setSelectedUser(null); setUserSearch("") }}
                                    className="text-xs text-chrome-400 hover:text-white transition-colors"
                                >
                                    Change
                                </button>
                            </div>
                        ) : (
                            <div>
                                <input
                                    type="text"
                                    value={userSearch}
                                    onChange={(e) => handleUserSearch(e.target.value)}
                                    placeholder="Search by name, email, or Discord ID"
                                    className="w-full bg-black/30 border border-white/10 rounded-lg px-4 py-2.5 text-sm text-white placeholder:text-chrome-600 outline-none focus:border-brand-gold/30 transition-colors"
                                />
                                {userResults.length > 0 && (
                                    <div className="mt-1 border border-white/10 rounded-lg overflow-hidden bg-chrome-950">
                                        {userResults.map((u) => (
                                            <button
                                                key={u.id}
                                                onClick={() => {
                                                    setSelectedUser(u)
                                                    setUserResults([])
                                                    setUserSearch("")
                                                }}
                                                className="flex items-center gap-2 w-full px-3 py-2 text-sm text-left hover:bg-white/5 transition-colors"
                                            >
                                                {u.image ? (
                                                    <Image src={u.image} alt="" width={20} height={20} className="rounded-full" />
                                                ) : (
                                                    <div className="w-5 h-5 rounded-full bg-chrome-800 flex items-center justify-center text-[8px] font-bold text-chrome-400">
                                                        {u.name?.charAt(0)?.toUpperCase() || "?"}
                                                    </div>
                                                )}
                                                <span className="text-white">{u.name || "Unknown"}</span>
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>

                    {/* Category */}
                    <div>
                        <label className="block text-xs font-semibold text-chrome-400 uppercase tracking-wider mb-2">
                            Category
                        </label>
                        <select
                            value={cfSupportTypeId}
                            onChange={(e) => setCfSupportTypeId(e.target.value)}
                            className="w-full bg-black/30 border border-white/10 rounded-lg px-4 py-2.5 text-sm text-white outline-none focus:border-brand-gold/30 transition-colors"
                        >
                            <option value="">Select a category</option>
                            {supportTypes.filter(st => st.active).map((st) => (
                                <option key={st.id} value={st.id}>{st.name}</option>
                            ))}
                        </select>
                    </div>

                    {/* Subject */}
                    <div>
                        <label className="block text-xs font-semibold text-chrome-400 uppercase tracking-wider mb-2">
                            Subject
                        </label>
                        <input
                            type="text"
                            value={cfSubject}
                            onChange={(e) => setCfSubject(e.target.value)}
                            placeholder="Brief description"
                            className="w-full bg-black/30 border border-white/10 rounded-lg px-4 py-2.5 text-sm text-white placeholder:text-chrome-600 outline-none focus:border-brand-gold/30 transition-colors"
                            maxLength={200}
                        />
                    </div>

                    {/* Priority */}
                    <div>
                        <label className="block text-xs font-semibold text-chrome-400 uppercase tracking-wider mb-2">
                            Priority
                        </label>
                        <select
                            value={cfPriority}
                            onChange={(e) => setCfPriority(e.target.value)}
                            className="w-full bg-black/30 border border-white/10 rounded-lg px-4 py-2.5 text-sm text-white outline-none focus:border-brand-gold/30 transition-colors"
                        >
                            <option value="low">Low</option>
                            <option value="normal">Normal</option>
                            <option value="high">High</option>
                            <option value="urgent">Urgent</option>
                        </select>
                    </div>

                    {/* Message */}
                    <div>
                        <label className="block text-xs font-semibold text-chrome-400 uppercase tracking-wider mb-2">
                            Message
                        </label>
                        <RichTextEditor
                            value={cfMessage}
                            onChange={setCfMessage}
                            placeholder="Describe the issue..."
                            minHeight="80px"
                        />
                    </div>

                    {cfError && <p className="text-xs text-red-400">{cfError}</p>}
                </div>
            </Dialog>
        </>
    )
}
