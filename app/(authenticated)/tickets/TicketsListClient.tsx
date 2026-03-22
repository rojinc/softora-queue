"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Dialog } from "@/components/ui/Dialog"
import { MetallicButton } from "@/components/MetallicButton"
import { RichTextEditor } from "@/components/ui/RichTextEditor"
import { createTicket } from "./actions"
import { cn } from "@/lib/utils"

interface SupportType {
    id: string
    name: string
    description: string | null
}

interface Ticket {
    id: string
    subject: string
    status: string
    priority: string
    createdAt: string
    updatedAt: string
    supportType: { name: string }
    assignedTo: { name: string | null; image: string | null } | null
    _count: { messages: number }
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

function formatDate(dateStr: string) {
    return new Date(dateStr).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
    })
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
    return formatDate(dateStr)
}

export function TicketsListClient({
    tickets,
    supportTypes,
}: {
    tickets: Ticket[]
    supportTypes: SupportType[]
}) {
    const router = useRouter()
    const [isPending, startTransition] = useTransition()
    const [showCreate, setShowCreate] = useState(false)
    const [statusFilter, setStatusFilter] = useState("all")
    // Form state
    const [subject, setSubject] = useState("")
    const [supportTypeId, setSupportTypeId] = useState("")
    const [priority, setPriority] = useState("normal")
    const [message, setMessage] = useState("")
    const [error, setError] = useState<string | null>(null)

    const resetForm = () => {
        setSubject("")
        setSupportTypeId("")
        setPriority("normal")
        setMessage("")
        setError(null)
    }

    function handleCreate() {
        if (!subject.trim() || !supportTypeId || !message.trim()) {
            setError("All fields are required")
            return
        }
        setError(null)
        startTransition(async () => {
            try {
                const ticketId = await createTicket({
                    subject,
                    supportTypeId,
                    priority,
                    message,
                })
                setShowCreate(false)
                resetForm()
                router.push(`/tickets/${ticketId}`)
            } catch (err) {
                setError(err instanceof Error ? err.message : "Failed to create ticket")
            }
        })
    }

    const filtered = statusFilter === "all" ? tickets : tickets.filter(t => t.status === statusFilter)

    return (
        <>
            {/* Toolbar */}
            <div className="flex items-center justify-between gap-3">
                <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="bg-black/30 border border-white/10 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-brand-gold/30 transition-colors"
                >
                    <option value="all">All Statuses</option>
                    {Object.entries(STATUS_META).map(([key, meta]) => (
                        <option key={key} value={key}>{meta.label}</option>
                    ))}
                </select>
                <MetallicButton size="sm" onClick={() => { resetForm(); setShowCreate(true) }}>
                    New Ticket
                </MetallicButton>
            </div>

            {/* Ticket list */}
            {filtered.length === 0 ? (
                <div className="text-center py-16 text-chrome-500">
                    <p className="text-lg font-medium mb-1">No tickets found</p>
                    <p className="text-sm">{statusFilter === "all" ? "Create a new ticket to get started." : "No tickets with this status."}</p>
                </div>
            ) : (
                <div className="flex flex-col gap-2">
                    {filtered.map((ticket) => {
                        const statusMeta = STATUS_META[ticket.status] || STATUS_META.open
                        const priorityMeta = PRIORITY_META[ticket.priority] || PRIORITY_META.normal
                        return (
                            <button
                                key={ticket.id}
                                onClick={() => router.push(`/tickets/${ticket.id}`)}
                                className="w-full text-left bg-black/30 border border-white/5 rounded-lg p-4 hover:border-white/10 hover:bg-black/40 transition-all group"
                            >
                                <div className="flex items-start justify-between gap-4">
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-2 mb-1">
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
                                        <div className="flex items-center gap-3 mt-1.5 text-xs text-chrome-500">
                                            <span>{ticket.supportType.name}</span>
                                            <span>{ticket._count.messages} {ticket._count.messages === 1 ? "message" : "messages"}</span>
                                            <span>{formatRelative(ticket.updatedAt)}</span>
                                        </div>
                                    </div>
                                    {ticket.assignedTo?.name && (
                                        <span className="text-xs text-chrome-500 shrink-0">
                                            {ticket.assignedTo.name}
                                        </span>
                                    )}
                                </div>
                            </button>
                        )
                    })}
                </div>
            )}

            {/* Create Dialog */}
            <Dialog
                isOpen={showCreate}
                onClose={() => setShowCreate(false)}
                title="New Support Ticket"
                description="Select a category and describe your issue. We will respond as soon as possible."
                footer={
                    <>
                        <MetallicButton variant="ghost" size="sm" onClick={() => setShowCreate(false)}>
                            Cancel
                        </MetallicButton>
                        <MetallicButton size="sm" onClick={handleCreate} disabled={isPending}>
                            {isPending ? "Creating..." : "Create Ticket"}
                        </MetallicButton>
                    </>
                }
            >
                <div className="flex flex-col gap-4">
                    {/* Support Type */}
                    <div>
                        <label className="block text-xs font-semibold text-chrome-400 uppercase tracking-wider mb-2">
                            Category
                        </label>
                        <select
                            value={supportTypeId}
                            onChange={(e) => setSupportTypeId(e.target.value)}
                            className="w-full bg-black/30 border border-white/10 rounded-lg px-4 py-2.5 text-sm text-white outline-none focus:border-brand-gold/30 transition-colors"
                        >
                            <option value="">Select a category</option>
                            {supportTypes.map((st) => (
                                <option key={st.id} value={st.id}>{st.name}</option>
                            ))}
                        </select>
                        {supportTypes.length === 0 && (
                            <p className="text-xs text-chrome-500 mt-1">No support categories available.</p>
                        )}
                    </div>

                    {/* Subject */}
                    <div>
                        <label className="block text-xs font-semibold text-chrome-400 uppercase tracking-wider mb-2">
                            Subject
                        </label>
                        <input
                            type="text"
                            value={subject}
                            onChange={(e) => setSubject(e.target.value)}
                            placeholder="Brief description of your issue"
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
                            value={priority}
                            onChange={(e) => setPriority(e.target.value)}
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
                            value={message}
                            onChange={setMessage}
                            placeholder="Describe your issue in detail..."
                            minHeight="100px"
                        />
                    </div>

                    {error && (
                        <p className="text-xs text-red-400 mt-1">{error}</p>
                    )}
                </div>
            </Dialog>
        </>
    )
}
