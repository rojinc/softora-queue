"use client"

import { useState, useTransition, useRef, useEffect } from "react"
import { useRouter } from "next/navigation"
import Image from "next/image"
import Link from "next/link"
import { MetallicButton } from "@/components/MetallicButton"
import { RichTextEditor, RichTextDisplay } from "@/components/ui/RichTextEditor"
import {
    replyToTicket,
    closeTicket,
    reopenTicket,
    updateTicketStatus,
    assignTicket,
} from "../../../tickets/actions"
import { cn } from "@/lib/utils"

interface TicketMessage {
    id: string
    content: string
    isAdmin: boolean
    createdAt: string
    author: {
        id: string
        name: string | null
        image: string | null
        isAdmin: boolean
    }
}

interface TicketData {
    id: string
    subject: string
    status: string
    priority: string
    createdAt: string
    updatedAt: string
    closedAt: string | null
    supportType: { name: string }
    createdBy: { id: string; name: string | null; image: string | null; discordId: string | null }
    assignedTo: { id: string; name: string | null; image: string | null } | null
    closedBy: { name: string | null } | null
    messages: TicketMessage[]
}

interface Admin {
    id: string
    name: string | null
    image: string | null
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

const ALL_STATUSES = ["open", "in_progress", "awaiting_reply", "resolved", "closed"]

function formatDate(dateStr: string) {
    return new Date(dateStr).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
    })
}

export function AdminTicketDetailClient({
    ticket,
    admins,
    currentUserId,
}: {
    ticket: TicketData
    admins: Admin[]
    currentUserId: string
}) {
    const router = useRouter()
    const [isPending, startTransition] = useTransition()
    const [reply, setReply] = useState("")
    const [error, setError] = useState<string | null>(null)
    const messagesEndRef = useRef<HTMLDivElement>(null)

    const statusMeta = STATUS_META[ticket.status] || STATUS_META.open
    const priorityMeta = PRIORITY_META[ticket.priority] || PRIORITY_META.normal
    const isClosed = ticket.status === "closed"

    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: "smooth" })
    }, [ticket.messages.length])

    function handleReply() {
        if (!reply.trim()) { setError("Message cannot be empty"); return }
        setError(null)
        startTransition(async () => {
            try {
                await replyToTicket(ticket.id, reply)
                setReply("")
                router.refresh()
            } catch (err) {
                setError(err instanceof Error ? err.message : "Failed to send reply")
            }
        })
    }

    function handleStatusChange(status: string) {
        startTransition(async () => {
            try {
                if (status === "closed") {
                    await closeTicket(ticket.id)
                } else {
                    await updateTicketStatus(ticket.id, status)
                }
                router.refresh()
            } catch (err) {
                setError(err instanceof Error ? err.message : "Failed to update status")
            }
        })
    }

    function handleReopen() {
        startTransition(async () => {
            try {
                await reopenTicket(ticket.id)
                router.refresh()
            } catch (err) {
                setError(err instanceof Error ? err.message : "Failed to reopen")
            }
        })
    }

    function handleAssign(adminId: string | null) {
        startTransition(async () => {
            try {
                await assignTicket(ticket.id, adminId)
                router.refresh()
            } catch (err) {
                setError(err instanceof Error ? err.message : "Failed to assign")
            }
        })
    }

    return (
        <>
            {/* Back link */}
            <Link
                href="/admin/tickets"
                className="inline-flex items-center gap-1.5 text-sm text-chrome-400 hover:text-white transition-colors pl-2"
            >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6" /></svg>
                Back to Tickets
            </Link>

            {/* Header */}
            <div className="bg-black/30 border border-white/5 rounded-lg p-5">
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                    <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-2">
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
                        <h1 className="text-xl font-bold text-white mb-2">{ticket.subject}</h1>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-chrome-500">
                            <span>{ticket.supportType.name}</span>
                            <span>Created {formatDate(ticket.createdAt)}</span>
                            <span className="flex items-center gap-1.5">
                                By{" "}
                                {ticket.createdBy.image && (
                                    <Image src={ticket.createdBy.image} alt="" width={16} height={16} className="rounded-full" />
                                )}
                                <Link href={`/admin/users/${ticket.createdBy.id}`} className="text-brand-gold hover:underline">
                                    {ticket.createdBy.name || "Unknown"}
                                </Link>
                            </span>
                            {ticket.closedBy?.name && ticket.closedAt && (
                                <span>Closed by {ticket.closedBy.name} on {formatDate(ticket.closedAt)}</span>
                            )}
                        </div>
                    </div>
                </div>

                {/* Admin controls */}
                <div className="flex flex-wrap items-center gap-3 mt-4 pt-4 border-t border-white/5">
                    {/* Status selector */}
                    <div className="flex items-center gap-2">
                        <span className="text-xs text-chrome-500 font-semibold uppercase tracking-wider">Status</span>
                        <div className="flex gap-1">
                            {(isClosed ? ["open"] : ALL_STATUSES).map((s) => {
                                if (s === ticket.status) return null
                                const meta = STATUS_META[s] || STATUS_META.open
                                return (
                                    <button
                                        key={s}
                                        onClick={() => s === "open" && isClosed ? handleReopen() : handleStatusChange(s)}
                                        disabled={isPending}
                                        className="px-2 py-1 text-[10px] font-medium rounded border border-white/10 text-chrome-400 hover:text-white hover:bg-white/5 transition-colors"
                                    >
                                        {isClosed && s === "open" ? "Reopen" : meta.label}
                                    </button>
                                )
                            })}
                        </div>
                    </div>

                    <div className="w-px h-5 bg-white/10" />

                    {/* Assign */}
                    <div className="flex items-center gap-2">
                        <span className="text-xs text-chrome-500 font-semibold uppercase tracking-wider">Assign</span>
                        <select
                            value={ticket.assignedTo?.id || ""}
                            onChange={(e) => handleAssign(e.target.value || null)}
                            disabled={isPending}
                            className="bg-black/30 border border-white/10 rounded px-2 py-1 text-xs text-white outline-none focus:border-brand-gold/30 transition-colors"
                        >
                            <option value="">Unassigned</option>
                            {admins.map((a) => (
                                <option key={a.id} value={a.id}>{a.name || "Admin"}</option>
                            ))}
                        </select>
                    </div>
                </div>
            </div>

            {/* Messages */}
            <div className="flex flex-col gap-3">
                {ticket.messages.map((msg) => (
                    <div
                        key={msg.id}
                        className={cn(
                            "border rounded-lg p-4",
                            msg.isAdmin
                                ? "bg-brand-gold/[0.03] border-brand-gold/10"
                                : "bg-black/20 border-white/5"
                        )}
                    >
                        <div className="flex items-center gap-2.5 mb-3">
                            {msg.author.image ? (
                                <Image
                                    src={msg.author.image}
                                    alt=""
                                    width={28}
                                    height={28}
                                    className="rounded-full"
                                />
                            ) : (
                                <div className="w-7 h-7 rounded-full bg-chrome-800 flex items-center justify-center text-[10px] font-bold text-chrome-400">
                                    {msg.author.name?.charAt(0)?.toUpperCase() || "?"}
                                </div>
                            )}
                            <div className="flex items-center gap-2">
                                <span className={cn(
                                    "text-sm font-medium",
                                    msg.isAdmin ? "text-brand-gold" : "text-white"
                                )}>
                                    {msg.author.name || "Unknown"}
                                </span>
                                {msg.isAdmin && (
                                    <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-widest bg-brand-gold/10 text-brand-gold border border-brand-gold/20">
                                        Staff
                                    </span>
                                )}
                                <span className="text-xs text-chrome-600">{formatDate(msg.createdAt)}</span>
                            </div>
                        </div>
                        <RichTextDisplay content={msg.content} />
                    </div>
                ))}
                <div ref={messagesEndRef} />
            </div>

            {/* Reply box */}
            {!isClosed ? (
                <div className="bg-black/30 border border-white/5 rounded-lg p-4">
                    <label className="block text-xs font-semibold text-chrome-400 uppercase tracking-wider mb-2">
                        Staff Reply
                    </label>
                    <RichTextEditor
                        value={reply}
                        onChange={setReply}
                        placeholder="Type your reply..."
                        minHeight="80px"
                    />
                    {error && <p className="text-xs text-red-400 mt-2">{error}</p>}
                    <div className="flex justify-end mt-3">
                        <MetallicButton size="sm" onClick={handleReply} disabled={isPending}>
                            {isPending ? "Sending..." : "Send Reply"}
                        </MetallicButton>
                    </div>
                </div>
            ) : (
                <div className="text-center py-6 text-chrome-500 text-sm">
                    This ticket is closed. Reopen it to continue the conversation.
                </div>
            )}
        </>
    )
}
