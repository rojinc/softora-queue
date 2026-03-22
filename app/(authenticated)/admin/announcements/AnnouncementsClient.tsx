"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Dialog } from "@/components/ui/Dialog"
import {
    createAnnouncement,
    deleteAnnouncement,
    toggleAnnouncementActive,
    updateAnnouncement,
} from "./actions"

const TYPES = [
    { value: "info", label: "Info", color: "bg-blue-500/10 text-blue-400 border-blue-500/30" },
    { value: "warning", label: "Warning", color: "bg-amber-500/10 text-amber-400 border-amber-500/30" },
    { value: "maintenance", label: "Maintenance", color: "bg-orange-500/10 text-orange-400 border-orange-500/30" },
    { value: "update", label: "Update", color: "bg-emerald-500/10 text-emerald-400 border-emerald-500/30" },
    { value: "critical", label: "Critical", color: "bg-red-500/10 text-red-400 border-red-500/30" },
] as const

type AnnouncementType = (typeof TYPES)[number]["value"]

interface Announcement {
    id: string
    title: string
    message: string
    type: string
    active: boolean
    expiresAt: string | null
    createdAt: string
    createdBy: { name: string | null; image: string | null }
    _count: { dismissals: number }
}

function getTypeMeta(type: string) {
    return TYPES.find((t) => t.value === type) || TYPES[0]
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

function isExpired(expiresAt: string | null) {
    if (!expiresAt) return false
    return new Date(expiresAt) < new Date()
}

export function AnnouncementsClient({ announcements }: { announcements: Announcement[] }) {
    const router = useRouter()
    const [isPending, startTransition] = useTransition()

    // Dialog state
    const [showCreate, setShowCreate] = useState(false)
    const [editTarget, setEditTarget] = useState<Announcement | null>(null)
    const [deleteTarget, setDeleteTarget] = useState<Announcement | null>(null)

    // Form state
    const [title, setTitle] = useState("")
    const [message, setMessage] = useState("")
    const [type, setType] = useState<AnnouncementType>("info")
    const [expiresAt, setExpiresAt] = useState("")
    const [error, setError] = useState<string | null>(null)

    const resetForm = () => {
        setTitle("")
        setMessage("")
        setType("info")
        setExpiresAt("")
        setError(null)
    }

    const openCreate = () => {
        resetForm()
        setShowCreate(true)
    }

    const openEdit = (a: Announcement) => {
        setTitle(a.title)
        setMessage(a.message)
        setType(a.type as AnnouncementType)
        setExpiresAt(a.expiresAt ? new Date(a.expiresAt).toISOString().slice(0, 16) : "")
        setError(null)
        setEditTarget(a)
    }

    const handleCreateSubmit = () => {
        setError(null)
        startTransition(async () => {
            try {
                await createAnnouncement({
                    title,
                    message,
                    type,
                    expiresAt: expiresAt || null,
                })
                setShowCreate(false)
                resetForm()
                router.refresh()
            } catch (e) {
                setError(e instanceof Error ? e.message : "Failed to create announcement")
            }
        })
    }

    const handleEditSubmit = () => {
        if (!editTarget) return
        setError(null)
        startTransition(async () => {
            try {
                await updateAnnouncement(editTarget.id, {
                    title,
                    message,
                    type,
                    expiresAt: expiresAt || null,
                })
                setEditTarget(null)
                resetForm()
                router.refresh()
            } catch (e) {
                setError(e instanceof Error ? e.message : "Failed to update announcement")
            }
        })
    }

    const handleDelete = () => {
        if (!deleteTarget) return
        startTransition(async () => {
            try {
                await deleteAnnouncement(deleteTarget.id)
                setDeleteTarget(null)
                router.refresh()
            } catch (e) {
                setError(e instanceof Error ? e.message : "Failed to delete")
            }
        })
    }

    const handleToggle = (a: Announcement) => {
        startTransition(async () => {
            await toggleAnnouncementActive(a.id, !a.active)
            router.refresh()
        })
    }

    const activeCount = announcements.filter((a) => a.active && !isExpired(a.expiresAt)).length

    return (
        <>
            {/* Header Actions */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                    <span className="text-sm text-chrome-500">
                        {announcements.length} total &middot; {activeCount} active
                    </span>
                </div>
                <button
                    onClick={openCreate}
                    className="px-4 py-2 text-sm font-medium bg-brand-gold hover:bg-brand-gold-light text-chrome-950 rounded transition-colors"
                >
                    + New Announcement
                </button>
            </div>

            {/* Announcements List */}
            {announcements.length === 0 ? (
                <div className="border border-dashed border-white/10 rounded-lg p-12 text-center">
                    <p className="text-chrome-500 text-sm">No announcements yet. Create one to notify your players.</p>
                </div>
            ) : (
                <div className="flex flex-col gap-3">
                    {announcements.map((a) => {
                        const meta = getTypeMeta(a.type)
                        const expired = isExpired(a.expiresAt)
                        const effectivelyActive = a.active && !expired

                        return (
                            <div
                                key={a.id}
                                className={`border rounded-lg p-4 sm:p-5 transition-colors ${
                                    effectivelyActive
                                        ? "bg-black/30 border-white/10"
                                        : "bg-black/10 border-white/5 opacity-60"
                                }`}
                            >
                                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                                    {/* Left: content */}
                                    <div className="flex-1 min-w-0">
                                        <div className="flex flex-wrap items-center gap-2 mb-2">
                                            <span className={`px-2 py-0.5 text-xs font-semibold rounded border ${meta.color}`}>
                                                {meta.label}
                                            </span>
                                            {!a.active && (
                                                <span className="px-2 py-0.5 text-xs font-medium rounded border bg-white/5 text-chrome-500 border-white/10">
                                                    Disabled
                                                </span>
                                            )}
                                            {expired && (
                                                <span className="px-2 py-0.5 text-xs font-medium rounded border bg-red-500/10 text-red-400 border-red-500/20">
                                                    Expired
                                                </span>
                                            )}
                                        </div>
                                        <h3 className="text-white font-semibold text-base truncate">{a.title}</h3>
                                        <p className="text-chrome-400 text-sm mt-1 line-clamp-2">{a.message}</p>
                                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-3 text-xs text-chrome-500">
                                            <span>By {a.createdBy.name || "Unknown"}</span>
                                            <span>{formatDate(a.createdAt)}</span>
                                            {a.expiresAt && (
                                                <span>
                                                    Expires {formatDate(a.expiresAt)}
                                                </span>
                                            )}
                                            <span>{a._count.dismissals} dismissed</span>
                                        </div>
                                    </div>

                                    {/* Right: actions */}
                                    <div className="flex items-center gap-2 shrink-0">
                                        <button
                                            onClick={() => handleToggle(a)}
                                            disabled={isPending}
                                            title={a.active ? "Disable" : "Enable"}
                                            className={`p-2 rounded border transition-colors text-xs disabled:opacity-50 ${
                                                a.active
                                                    ? "border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/10"
                                                    : "border-white/10 text-chrome-500 hover:bg-white/5"
                                            }`}
                                        >
                                            {a.active ? "ON" : "OFF"}
                                        </button>
                                        <button
                                            onClick={() => openEdit(a)}
                                            disabled={isPending}
                                            className="p-2 rounded border border-white/10 text-chrome-400 hover:text-white hover:bg-white/5 transition-colors text-xs disabled:opacity-50"
                                        >
                                            Edit
                                        </button>
                                        <button
                                            onClick={() => setDeleteTarget(a)}
                                            disabled={isPending}
                                            className="p-2 rounded border border-brand-red/30 text-red-400 hover:bg-brand-red/10 transition-colors text-xs disabled:opacity-50"
                                        >
                                            Delete
                                        </button>
                                    </div>
                                </div>
                            </div>
                        )
                    })}
                </div>
            )}

            {/* ── Create Dialog ── */}
            <Dialog
                isOpen={showCreate}
                onClose={() => !isPending && setShowCreate(false)}
                title="Create Announcement"
                description="This will be visible to all users on their dashboard."
                footer={
                    <>
                        <button
                            onClick={() => setShowCreate(false)}
                            disabled={isPending}
                            className="px-4 py-2 text-sm border border-white/10 rounded hover:bg-white/5 text-chrome-300 transition-colors disabled:opacity-50"
                        >
                            Cancel
                        </button>
                        <button
                            onClick={handleCreateSubmit}
                            disabled={isPending || !title.trim() || !message.trim()}
                            className="px-4 py-2 text-sm font-medium bg-brand-gold hover:bg-brand-gold-light text-chrome-950 rounded transition-colors disabled:opacity-50"
                        >
                            {isPending ? "Creating..." : "Publish"}
                        </button>
                    </>
                }
            >
                <AnnouncementForm
                    title={title}
                    message={message}
                    type={type}
                    expiresAt={expiresAt}
                    error={error}
                    onTitleChange={setTitle}
                    onMessageChange={setMessage}
                    onTypeChange={setType}
                    onExpiresAtChange={setExpiresAt}
                />
            </Dialog>

            {/* ── Edit Dialog ── */}
            <Dialog
                isOpen={editTarget !== null}
                onClose={() => !isPending && setEditTarget(null)}
                title="Edit Announcement"
                footer={
                    <>
                        <button
                            onClick={() => setEditTarget(null)}
                            disabled={isPending}
                            className="px-4 py-2 text-sm border border-white/10 rounded hover:bg-white/5 text-chrome-300 transition-colors disabled:opacity-50"
                        >
                            Cancel
                        </button>
                        <button
                            onClick={handleEditSubmit}
                            disabled={isPending || !title.trim() || !message.trim()}
                            className="px-4 py-2 text-sm font-medium bg-brand-gold hover:bg-brand-gold-light text-chrome-950 rounded transition-colors disabled:opacity-50"
                        >
                            {isPending ? "Saving..." : "Save Changes"}
                        </button>
                    </>
                }
            >
                <AnnouncementForm
                    title={title}
                    message={message}
                    type={type}
                    expiresAt={expiresAt}
                    error={error}
                    onTitleChange={setTitle}
                    onMessageChange={setMessage}
                    onTypeChange={setType}
                    onExpiresAtChange={setExpiresAt}
                />
            </Dialog>

            {/* ── Delete Confirmation Dialog ── */}
            <Dialog
                isOpen={deleteTarget !== null}
                onClose={() => !isPending && setDeleteTarget(null)}
                title="Delete Announcement"
                description={
                    <span>
                        Permanently delete <strong className="text-white">&quot;{deleteTarget?.title}&quot;</strong>? This cannot be undone.
                    </span>
                }
                footer={
                    <>
                        <button
                            onClick={() => setDeleteTarget(null)}
                            disabled={isPending}
                            className="px-4 py-2 text-sm border border-white/10 rounded hover:bg-white/5 text-chrome-300 transition-colors disabled:opacity-50"
                        >
                            Cancel
                        </button>
                        <button
                            onClick={handleDelete}
                            disabled={isPending}
                            className="px-4 py-2 text-sm font-medium bg-brand-red hover:bg-red-800 text-white rounded transition-colors disabled:opacity-50"
                        >
                            {isPending ? "Deleting..." : "Delete"}
                        </button>
                    </>
                }
            />
        </>
    )
}

/* ── Reusable form fields ── */
function AnnouncementForm({
    title,
    message,
    type,
    expiresAt,
    error,
    onTitleChange,
    onMessageChange,
    onTypeChange,
    onExpiresAtChange,
}: {
    title: string
    message: string
    type: AnnouncementType
    expiresAt: string
    error: string | null
    onTitleChange: (v: string) => void
    onMessageChange: (v: string) => void
    onTypeChange: (v: AnnouncementType) => void
    onExpiresAtChange: (v: string) => void
}) {
    return (
        <div className="flex flex-col gap-4">
            {/* Type selector */}
            <div className="flex flex-col gap-1.5">
                <label className="text-xs text-chrome-500 uppercase tracking-wider">Type</label>
                <div className="flex flex-wrap gap-2">
                    {TYPES.map((t) => (
                        <button
                            key={t.value}
                            type="button"
                            onClick={() => onTypeChange(t.value)}
                            className={`px-3 py-1.5 text-xs font-medium rounded border transition-colors ${
                                type === t.value
                                    ? t.color + " ring-1 ring-white/20"
                                    : "border-white/10 text-chrome-500 hover:text-chrome-300 hover:bg-white/5"
                            }`}
                        >
                            {t.label}
                        </button>
                    ))}
                </div>
            </div>

            {/* Title */}
            <div className="flex flex-col gap-1.5">
                <label className="text-xs text-chrome-500 uppercase tracking-wider">Title</label>
                <input
                    type="text"
                    value={title}
                    onChange={(e) => onTitleChange(e.target.value)}
                    placeholder="e.g. Scheduled Maintenance"
                    className="w-full bg-black/40 border border-white/10 rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-brand-gold/50 transition-colors"
                />
            </div>

            {/* Message */}
            <div className="flex flex-col gap-1.5">
                <label className="text-xs text-chrome-500 uppercase tracking-wider">Message</label>
                <textarea
                    value={message}
                    onChange={(e) => onMessageChange(e.target.value)}
                    rows={3}
                    placeholder="Describe the announcement details..."
                    className="w-full bg-black/40 border border-white/10 rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-brand-gold/50 transition-colors resize-none"
                />
            </div>

            {/* Auto-expire */}
            <div className="flex flex-col gap-1.5">
                <label className="text-xs text-chrome-500 uppercase tracking-wider">Auto-Remove (optional)</label>
                <input
                    type="datetime-local"
                    value={expiresAt}
                    onChange={(e) => onExpiresAtChange(e.target.value)}
                    className="w-full bg-black/40 border border-white/10 rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-brand-gold/50 transition-colors scheme-dark"
                />
                <p className="text-xs text-chrome-600">Leave empty for no expiration. Expired announcements are hidden automatically.</p>
            </div>

            {error && (
                <p className="text-red-400 text-sm bg-brand-red/10 border border-brand-red/30 p-2 rounded">{error}</p>
            )}
        </div>
    )
}
