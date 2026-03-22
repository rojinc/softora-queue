"use client"

import { useState, useTransition, useCallback, useEffect } from "react"
import { createPortal } from "react-dom"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { Dialog } from "@/components/ui/Dialog"
import { DragDropContext, Droppable, Draggable, type DropResult } from "@hello-pangea/dnd"
import { createQueue, deleteQueue, deleteServer, regenerateApiKey, updateServer, reorderQueues, updateQueueReservedSlots } from "../actions"
import { getQueueList, getQueueStatusSummary, moveQueuePosition, moveToExactPosition, clearQueue, getConnectedPlayers, getConnectedPlayersCount, getServerLiveStatus, type QueueUser, type ConnectedPlayer } from "../queue-actions"
import { useQueueWS } from "@/hooks/useQueueWS"

interface Queue {
    id: string
    name: string
    priority: number
    discordRoleId: string
    reservedSlots: number
}

interface Server {
    id: string
    name: string
    apiKey: string
    slots: number
    allowlistEnabled: boolean
    allowlistRoleId: string | null
    offerTimeoutSecs: number
    joinTimeoutSecs: number
    rejoinWindowSecs: number
    status: string
    lastHeartbeatAt: Date | null
    devRoleId: string | null
    createdAt: Date
}

export function ServerDetailClient({ server, queues }: { server: Server; queues: Queue[] }) {
    const router = useRouter()
    const [isPending, startTransition] = useTransition()

    // Live Queue state
    const [liveQueue, setLiveQueue] = useState<QueueUser[]>([])
    const [queueTotal, setQueueTotal] = useState(0)
    const [page, setPage] = useState(1)
    const pageSize = 10
    const [search, setSearch] = useState("")
    const [debouncedSearch, setDebouncedSearch] = useState("")
    const [queueLoading, setQueueLoading] = useState(true)
    const [queueTimestamp, setQueueTimestamp] = useState(Date.now)

    // Offered / Accepted status lists
    const [offeredPlayers, setOfferedPlayers] = useState<QueueUser[]>([])
    const [acceptedPlayers, setAcceptedPlayers] = useState<QueueUser[]>([])

    // Live server status (keeps badge current without full page reload)
    const [liveStatus, setLiveStatus] = useState(server.status)
    const [liveHeartbeat, setLiveHeartbeat] = useState<Date | null>(server.lastHeartbeatAt)

    // Connected players state
    const [connectedPlayers, setConnectedPlayers] = useState<ConnectedPlayer[]>([])
    const [connectedTotal, setConnectedTotal] = useState(0)
    const [connectedPage, setConnectedPage] = useState(1)
    const [connectedSearch, setConnectedSearch] = useState("")
    const [debouncedConnectedSearch, setDebouncedConnectedSearch] = useState("")

    // Active tab for queue sections
    const [activeTab, setActiveTab] = useState<"waiting" | "offered" | "accepted" | "connected">("waiting")

    // Edit Position State
    const [showEditPosition, setShowEditPosition] = useState(false)
    const [editUserId, setEditUserId] = useState<string | null>(null)
    const [editPosTarget, setEditPosTarget] = useState("")

    useEffect(() => {
        const timer = setTimeout(() => {
            setDebouncedSearch(search)
            setPage(1)
        }, 300)
        return () => clearTimeout(timer)
    }, [search])

    useEffect(() => {
        const timer = setTimeout(() => {
            setDebouncedConnectedSearch(connectedSearch)
            setConnectedPage(1)
        }, 300)
        return () => clearTimeout(timer)
    }, [connectedSearch])

    // API Key
    const [showKey, setShowKey] = useState(false)
    const [copiedKey, setCopiedKey] = useState(false)

    // Dialogs
    const [showAddQueue, setShowAddQueue] = useState(false)
    const [showDeleteServer, setShowDeleteServer] = useState(false)
    const [showRegenKey, setShowRegenKey] = useState(false)
    const [deleteQueueId, setDeleteQueueId] = useState<string | null>(null)
    const [showClearConfirm, setShowClearConfirm] = useState(false)
    const [showErrorDialog, setShowErrorDialog] = useState(false)
    const [errorDialogMessage, setErrorDialogMessage] = useState("")

    // Queue form
    const [queueName, setQueueName] = useState("")
    const [queuePriority, setQueuePriority] = useState("1")
    const [queueRoleId, setQueueRoleId] = useState("")
    const [queueReservedSlots, setQueueReservedSlots] = useState("0")
    const [error, setError] = useState<string | null>(null)

    // Edit server form
    const [showEditServer, setShowEditServer] = useState(false)
    const [editName, setEditName] = useState(server.name)
    const [editSlots, setEditSlots] = useState(String(server.slots))
    const [editAllowlistEnabled, setEditAllowlistEnabled] = useState(server.allowlistEnabled)
    const [editAllowlistRoleId, setEditAllowlistRoleId] = useState(server.allowlistRoleId || "")
    const [editOfferTimeout, setEditOfferTimeout] = useState(String(server.offerTimeoutSecs))
    const [editJoinTimeout, setEditJoinTimeout] = useState(String(server.joinTimeoutSecs))
    const [editRejoinWindow, setEditRejoinWindow] = useState(String(server.rejoinWindowSecs))
    const [editDevRoleId, setEditDevRoleId] = useState(server.devRoleId || "")
    const [editMaintenance, setEditMaintenance] = useState(server.status === "maintenance")

    // Reserved slots editing
    const [editReservedQueueId, setEditReservedQueueId] = useState<string | null>(null)
    const [editReservedSlots, setEditReservedSlots] = useState("")

    const showError = (message: string) => {
        setErrorDialogMessage(message)
        setShowErrorDialog(true)
    }

    const copyApiKey = () => {
        navigator.clipboard.writeText(server.apiKey)
        setCopiedKey(true)
        setTimeout(() => setCopiedKey(false), 2000)
    }

    // Polling / WebSocket for live queue list
    const fetchQueue = useCallback(async () => {
        try {
            const basePromises = Promise.all([
                getQueueList(server.id, page, pageSize, debouncedSearch),
                getQueueStatusSummary(server.id),
            ])

            // Only fetch full connected player data when on the "connected" tab;
            // otherwise just fetch the count for the badge
            const connectedPromise = activeTab === "connected"
                ? getConnectedPlayers(server.id, connectedPage, pageSize, debouncedConnectedSearch)
                : getConnectedPlayersCount(server.id).then((total) => ({ data: [] as ConnectedPlayer[], total }))

            const [[queueResponse, statusSummary], connected, serverStatus] = await Promise.all([
                basePromises,
                connectedPromise,
                getServerLiveStatus(server.id),
            ])

            setLiveStatus(serverStatus.status)
            setLiveHeartbeat(serverStatus.lastHeartbeatAt)
            setLiveQueue(queueResponse.data)
            setQueueTotal(queueResponse.total)
            setOfferedPlayers(statusSummary.offered)
            setAcceptedPlayers(statusSummary.accepted)
            if (activeTab === "connected") {
                setConnectedPlayers(connected.data)
            }
            setConnectedTotal(connected.total)
            setQueueTimestamp(Date.now())
            setQueueLoading(false)
        } catch (e) {
            console.error("Failed to fetch queue", e)
        }
    }, [server.id, page, pageSize, debouncedSearch, activeTab, connectedPage, debouncedConnectedSearch])

    useEffect(() => {
        // Initial data fetch — intentional fire-and-forget
        let cancelled = false
            ; (async () => {
                if (!cancelled) await fetchQueue()
            })()
        return () => { cancelled = true }
    }, [fetchQueue])

    const { connected: wsConnected } = useQueueWS(
        (event) => {
            if (event.serverId === server.id) {
                // Instantly apply status from the event payload
                if (event.type === "server:status" && event.data?.status) {
                    setLiveStatus(event.data.status as string)
                }
                // Admin page needs full server-action data (queue list, status summary, etc.)
                fetchQueue()
            }
        },
        fetchQueue,
        15000 // fallback to 15s poll if disconnected
    )

    const handleMoveQueue = async (userId: string, direction: 'up' | 'down') => {
        try {
            // The action now also publishes a `queue:update` WS event
            await moveQueuePosition(server.id, userId, direction)
        } catch (e) {
            showError(e instanceof Error ? e.message : "Failed to move queue")
        }
    }

    const handleEditPositionSubmit = () => {
        if (!editUserId) return
        const pos = parseInt(editPosTarget)
        if (isNaN(pos) || pos < 1 || pos > queueTotal) {
            showError(`Target position must be between 1 and ${queueTotal}`)
            return
        }
        startTransition(async () => {
            try {
                await moveToExactPosition(server.id, editUserId, pos)
                setShowEditPosition(false)
                setEditUserId(null)
            } catch (e) {
                showError(e instanceof Error ? e.message : "Failed to move position")
            }
        })
    }

    const handleClearQueue = async () => {
        setShowClearConfirm(false)
        try {
            await clearQueue(server.id)
        } catch (e) {
            showError(e instanceof Error ? e.message : "Failed to clear queue")
        }
    }

    const handleAddQueue = () => {
        setError(null)
        startTransition(async () => {
            try {
                await createQueue(server.id, queueName, parseInt(queuePriority) || 1, queueRoleId, parseInt(queueReservedSlots) || 0)
                setShowAddQueue(false)
                setQueueName("")
                setQueuePriority("1")
                setQueueRoleId("")
                setQueueReservedSlots("0")
            } catch (e) {
                setError(e instanceof Error ? e.message : "An error occurred")
            }
        })
    }

    const handleDragEnd = (result: DropResult) => {
        if (!result.destination || result.source.index === result.destination.index) return

        // Compute new order
        const reordered = Array.from(queues)
        const [moved] = reordered.splice(result.source.index, 1)
        reordered.splice(result.destination.index, 0, moved)

        const orderedIds = reordered.map(q => q.id)

        startTransition(async () => {
            try {
                await reorderQueues(server.id, orderedIds)
            } catch (e) {
                setError(e instanceof Error ? e.message : "An error occurred")
            }
        })
    }

    const handleDeleteQueue = () => {
        if (!deleteQueueId) return
        startTransition(async () => {
            try {
                await deleteQueue(deleteQueueId)
                setDeleteQueueId(null)
            } catch (e) {
                setError(e instanceof Error ? e.message : "An error occurred")
            }
        })
    }

    const handleUpdateReservedSlots = () => {
        if (!editReservedQueueId) return
        const slots = parseInt(editReservedSlots)
        if (isNaN(slots) || slots < 0) {
            setError("Reserved slots must be 0 or greater.")
            return
        }
        setError(null)
        startTransition(async () => {
            try {
                await updateQueueReservedSlots(editReservedQueueId, slots)
                setEditReservedQueueId(null)
                setEditReservedSlots("")
            } catch (e) {
                setError(e instanceof Error ? e.message : "An error occurred")
            }
        })
    }

    const handleDeleteServer = () => {
        startTransition(async () => {
            try {
                await deleteServer(server.id)
                router.push("/admin/servers")
            } catch (e) {
                setError(e instanceof Error ? e.message : "An error occurred")
            }
        })
    }

    const handleRegenKey = () => {
        startTransition(async () => {
            try {
                await regenerateApiKey(server.id)
                setShowRegenKey(false)
            } catch (e) {
                setError(e instanceof Error ? e.message : "An error occurred")
            }
        })
    }

    const handleEditServer = () => {
        setError(null)
        startTransition(async () => {
            try {
                await updateServer(
                    server.id,
                    editName,
                    parseInt(editSlots) || 64,
                    editAllowlistEnabled,
                    editAllowlistRoleId,
                    parseInt(editOfferTimeout) || 60,
                    parseInt(editJoinTimeout) || 480,
                    parseInt(editRejoinWindow) || 600,
                    editMaintenance,
                    editDevRoleId || null
                )
                setShowEditServer(false)
            } catch (e) {
                setError(e instanceof Error ? e.message : "An error occurred")
            }
        })
    }

    return (
        <>
            {/* Header */}
            <div className="flex items-center gap-3 mb-8">
                <Link href="/admin/servers" className="text-chrome-500 hover:text-white transition-colors text-sm">
                    ← Back to Servers
                </Link>
            </div>

            <div className="mb-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="min-w-0">
                    <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white mb-2 truncate">{server.name}</h1>
                    <p className="text-chrome-400 text-sm flex flex-wrap items-center gap-2">
                        {server.slots} slots · Created {new Date(server.createdAt).toLocaleDateString()}
                        {server.allowlistEnabled && (
                            <span className="px-2 py-0.5 bg-purple-500/10 text-purple-400 text-xs font-semibold rounded border border-purple-500/30">Allowlist Only</span>
                        )}
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 text-xs font-semibold rounded border ${liveStatus === "online"
                            ? "bg-green-500/10 text-green-400 border-green-500/30"
                            : liveStatus === "offline"
                                ? "bg-red-500/10 text-red-400 border-red-500/30"
                                : liveStatus === "restarting"
                                    ? "bg-blue-500/10 text-blue-400 border-blue-500/30"
                                    : "bg-amber-500/10 text-amber-400 border-amber-500/30"
                            }`}>
                            <span className={`inline-block w-1.5 h-1.5 rounded-full ${liveStatus === "online" ? "bg-green-400" : liveStatus === "offline" ? "bg-red-400" : liveStatus === "restarting" ? "bg-blue-400" : "bg-amber-400"}`} />
                            {liveStatus === "online" ? "Online" : liveStatus === "offline" ? "Offline" : liveStatus === "restarting" ? "Restarting" : "Maintenance"}
                        </span>
                        {liveHeartbeat && (
                            <span className="text-xs text-chrome-500" title={new Date(liveHeartbeat).toISOString()}>
                                Last heartbeat: {(() => {
                                    const seconds = Math.floor((queueTimestamp - new Date(liveHeartbeat).getTime()) / 1000)
                                    if (seconds < 60) return `${seconds}s ago`
                                    const minutes = Math.floor(seconds / 60)
                                    if (minutes < 60) return `${minutes}m ago`
                                    const hours = Math.floor(minutes / 60)
                                    return `${hours}h ago`
                                })()}
                            </span>
                        )}
                    </p>
                </div>
                <button
                    onClick={() => { setEditName(server.name); setEditSlots(String(server.slots)); setEditAllowlistEnabled(server.allowlistEnabled); setEditAllowlistRoleId(server.allowlistRoleId || ""); setEditOfferTimeout(String(server.offerTimeoutSecs)); setEditJoinTimeout(String(server.joinTimeoutSecs)); setEditRejoinWindow(String(server.rejoinWindowSecs)); setEditMaintenance(liveStatus === "maintenance"); setEditDevRoleId(server.devRoleId || ""); setShowEditServer(true) }}
                    className="shrink-0 px-4 py-2 text-sm text-chrome-400 hover:text-white border border-white/10 rounded hover:bg-white/5 transition-colors w-full sm:w-auto text-center"
                >
                    Edit Server
                </button>
            </div>


            {/* Priority Power Section */}
            <div className="bg-black/20 border border-white/10 rounded-lg p-6 mb-8 backdrop-blur-md">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                    <div>
                        <h2 className="text-sm font-semibold text-chrome-400 uppercase tracking-wider">Priority Power</h2>
                        <p className="text-xs text-chrome-500 mt-1">Drag and drop to reorder. Top = highest priority (joins first). Players are checked against Discord roles.</p>
                        {queues.length > 0 && (() => {
                            const totalReserved = queues.reduce((sum, q) => sum + q.reservedSlots, 0)
                            const isOverAllocated = totalReserved > server.slots
                            return (
                                <>
                                    <p className="text-xs text-chrome-500 mt-1">
                                        Reserved slots: <span className={`font-mono ${isOverAllocated ? 'text-red-400' : 'text-cyan-400'}`}>{totalReserved}</span> / <span className="text-white font-mono">{server.slots}</span> total
                                    </p>
                                    {isOverAllocated && (
                                        <div className="mt-2 px-3 py-2 bg-red-500/10 border border-red-500/30 rounded text-xs text-red-400 flex items-center gap-2">
                                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
                                            <span>Over-allocated by {totalReserved - server.slots} slot{totalReserved - server.slots !== 1 ? 's' : ''}. Reserved slots ({totalReserved}) exceed server capacity ({server.slots}). Players may not get offered slots correctly. Increase server slots or reduce reserved allocations.</span>
                                        </div>
                                    )}
                                    {totalReserved === server.slots && (
                                        <div className="mt-2 px-3 py-2 bg-amber-500/10 border border-amber-500/30 rounded text-xs text-amber-400 flex items-center gap-2">
                                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
                                            <span>All {server.slots} slots are reserved. No general-pool slots remain for players without matching priority roles.</span>
                                        </div>
                                    )}
                                </>
                            )
                        })()}
                    </div>
                    <button
                        onClick={() => setShowAddQueue(true)}
                        className="px-4 py-2 text-sm bg-brand-gold hover:bg-brand-gold-light text-chrome-950 font-bold rounded transition-colors shrink-0 w-full sm:w-auto"
                    >
                        + Add Power Tier
                    </button>
                </div>

                {queues.length === 0 ? (
                    <div className="text-center py-10 text-chrome-500">
                        <p className="text-sm">No priority tiers configured yet. Add one to get started.</p>
                    </div>
                ) : (
                    <DragDropContext onDragEnd={handleDragEnd}>
                        <Droppable droppableId="queues">
                            {(provided) => (
                                <div ref={provided.innerRef} {...provided.droppableProps} className="space-y-2">
                                    {queues.map((queue, idx) => (
                                        <Draggable key={queue.id} draggableId={queue.id} index={idx}>
                                            {(provided, snapshot) => {
                                                const child = (
                                                    <div
                                                        ref={provided.innerRef}
                                                        {...provided.draggableProps}
                                                        style={provided.draggableProps.style}
                                                        className={`flex items-center gap-4 px-4 py-3 rounded-lg border transition-colors ${snapshot.isDragging
                                                            ? "bg-chrome-900 border-brand-gold/40 shadow-lg shadow-brand-gold/10"
                                                            : "bg-black/20 border-white/5 hover:border-white/10"
                                                            }`}
                                                    >
                                                        {/* Drag Handle */}
                                                        <div
                                                            {...provided.dragHandleProps}
                                                            className="shrink-0 cursor-grab active:cursor-grabbing text-chrome-500 hover:text-chrome-300 transition-colors"
                                                            title="Drag to reorder"
                                                        >
                                                            <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
                                                                <circle cx="5" cy="3" r="1.5" />
                                                                <circle cx="11" cy="3" r="1.5" />
                                                                <circle cx="5" cy="8" r="1.5" />
                                                                <circle cx="11" cy="8" r="1.5" />
                                                                <circle cx="5" cy="13" r="1.5" />
                                                                <circle cx="11" cy="13" r="1.5" />
                                                            </svg>
                                                        </div>

                                                        {/* Priority Badge */}
                                                        <span className="shrink-0 inline-flex items-center justify-center w-8 h-8 rounded-full bg-brand-gold/10 text-brand-gold font-bold text-sm border border-brand-gold/30">
                                                            {idx + 1}
                                                        </span>

                                                        {/* Name */}
                                                        <span className="font-medium text-white grow">{queue.name}</span>

                                                        {/* Reserved Slots */}
                                                        <button
                                                            onClick={() => { setEditReservedQueueId(queue.id); setEditReservedSlots(String(queue.reservedSlots)) }}
                                                            className="shrink-0 px-2 py-1 text-xs font-mono rounded border transition-colors bg-cyan-500/10 text-cyan-400 border-cyan-500/30 hover:bg-cyan-500/20"
                                                            title="Edit reserved slots"
                                                        >
                                                            {queue.reservedSlots} reserved
                                                        </button>

                                                        {/* Discord Role ID */}
                                                        <span className="font-mono text-chrome-400 text-sm hidden sm:block">{queue.discordRoleId}</span>

                                                        {/* Delete */}
                                                        <button
                                                            onClick={() => setDeleteQueueId(queue.id)}
                                                            className="shrink-0 text-[#ff4d4f] hover:text-red-300 text-sm hover:underline transition-colors"
                                                        >
                                                            Delete
                                                        </button>
                                                    </div>
                                                )

                                                // Render in a portal while dragging to avoid
                                                // parent CSS transforms hiding the element
                                                if (snapshot.isDragging) {
                                                    return createPortal(child, document.body)
                                                }
                                                return child
                                            }}
                                        </Draggable>
                                    ))}
                                    {provided.placeholder}
                                </div>
                            )}
                        </Droppable>
                    </DragDropContext>
                )}
            </div>

            {/* Live Queue Section */}
            <div className="bg-black/20 border border-white/10 rounded-lg p-6 mb-8 backdrop-blur-md">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
                    <div>
                        <div className="flex items-center gap-2">
                            <h2 className="text-sm font-semibold text-chrome-400 uppercase tracking-wider">Live Queue</h2>
                            <div className={`w-2 h-2 rounded-full ${wsConnected ? "bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.6)]" : "bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.6)]"}`} title={wsConnected ? "WebSocket Connected" : "WebSocket Disconnected (Polling)"} />
                        </div>
                        <p className="text-xs text-chrome-500 mt-1">Real-time view of players across all queue states.</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <button
                            onClick={() => setShowClearConfirm(true)}
                            className="px-4 py-2 text-sm bg-red-500/20 hover:bg-red-500/30 text-red-400 border border-red-500/30 rounded transition-colors"
                        >
                            Clear Queue
                        </button>
                    </div>
                </div>

                {/* Tab Navigation */}
                <div className="flex border-b border-white/10 mb-4 gap-0 overflow-x-auto">
                    {([
                        { key: "waiting" as const, label: "Current Queue", count: queueTotal, activeTabClass: "border-blue-400", activeBadgeClass: "bg-blue-500/20 text-blue-400" },
                        { key: "offered" as const, label: "Offered Queue", count: offeredPlayers.length, activeTabClass: "border-yellow-400", activeBadgeClass: "bg-yellow-500/20 text-yellow-400" },
                        { key: "accepted" as const, label: "Waiting to Join", count: acceptedPlayers.length, activeTabClass: "border-green-400", activeBadgeClass: "bg-green-500/20 text-green-400" },
                        { key: "connected" as const, label: "In Server", count: connectedTotal, activeTabClass: "border-emerald-400", activeBadgeClass: "bg-emerald-500/20 text-emerald-400" },
                    ]).map((tab) => (
                        <button
                            key={tab.key}
                            onClick={() => setActiveTab(tab.key)}
                            className={`px-4 py-2.5 text-sm font-medium whitespace-nowrap transition-colors border-b-2 -mb-px ${activeTab === tab.key
                                ? `${tab.activeTabClass} text-white`
                                : "border-transparent text-chrome-500 hover:text-chrome-300"
                                }`}
                        >
                            {tab.label}
                            <span className={`ml-1.5 px-1.5 py-0.5 text-xs rounded-full font-mono ${activeTab === tab.key
                                ? tab.activeBadgeClass
                                : "bg-white/5 text-chrome-500"
                                }`}>
                                {tab.count}
                            </span>
                        </button>
                    ))}
                </div>

                {/* Tab: Current Queue (Waiting) */}
                {activeTab === "waiting" && (
                    <>
                        <div className="mb-4">
                            <input
                                type="text"
                                placeholder="Search name, id..."
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                className="bg-black/40 border border-white/10 rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-brand-gold/50 w-48 transition-colors"
                            />
                        </div>

                        {queueLoading ? (
                            <div className="text-center py-10 text-chrome-500">
                                <p className="text-sm animate-pulse">Loading live queue...</p>
                            </div>
                        ) : liveQueue.length === 0 ? (
                            <div className="text-center py-10 text-chrome-500">
                                <p className="text-sm">No players currently in queue.</p>
                            </div>
                        ) : (
                            <div className="overflow-x-auto rounded-lg border border-white/5">
                                <table className="w-full text-sm text-left text-chrome-300">
                                    <thead className="text-xs uppercase bg-black/40 text-chrome-500 border-b border-white/5">
                                        <tr>
                                            <th className="px-4 py-3 font-medium tracking-wider w-16">Pos</th>
                                            <th className="px-4 py-3 font-medium tracking-wider">Player</th>
                                            <th className="px-4 py-3 font-medium tracking-wider">Queue Type</th>
                                            <th className="px-4 py-3 font-medium tracking-wider text-right">Time</th>
                                            <th className="px-4 py-3 font-medium tracking-wider text-center w-24">Actions</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-white/5">
                                        {liveQueue.map((q) => (
                                            <tr key={q.entry.userId} className="hover:bg-white/5 transition-colors">
                                                <td className="px-4 py-3">
                                                    <span className="font-mono text-chrome-400">#{q.position}</span>
                                                </td>
                                                <td className="px-4 py-3">
                                                    <div className="font-medium text-white">{q.user.name || "Unknown"}</div>
                                                    {(q.user.steamHex || q.user.discordId) && (
                                                        <div className="text-xs text-chrome-500 font-mono mt-0.5 max-w-xs truncate">
                                                            {q.user.steamHex && `steam:${q.user.steamHex}`}
                                                            {q.user.steamHex && q.user.discordId && ' · '}
                                                            {q.user.discordId && `discord:${q.user.discordId}`}
                                                        </div>
                                                    )}
                                                </td>
                                                <td className="px-4 py-3">
                                                    <span className="px-2 py-1 bg-brand-gold/10 text-brand-gold text-xs font-semibold rounded border border-brand-gold/30">
                                                        {q.entry.queueName}
                                                    </span>
                                                </td>
                                                <td className="px-4 py-3 text-right">
                                                    <span className="text-chrome-400" suppressHydrationWarning>
                                                        {Math.floor((queueTimestamp - new Date(q.entry.joinedAt).getTime()) / 60000)}m
                                                    </span>
                                                </td>
                                                <td className="px-4 py-3">
                                                    <div className="flex items-center justify-center gap-1">
                                                        <button
                                                            onClick={() => { setEditUserId(q.entry.userId); setEditPosTarget(String(q.position)); setShowEditPosition(true) }}
                                                            className="p-1.5 text-chrome-400 hover:text-white hover:bg-white/10 rounded transition-colors"
                                                            title="Edit Position"
                                                        >
                                                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" /><path d="m15 5 4 4" /></svg>
                                                        </button>
                                                        <button
                                                            onClick={() => handleMoveQueue(q.entry.userId, 'up')}
                                                            disabled={q.position === 1}
                                                            className="p-1.5 text-chrome-400 hover:text-white hover:bg-white/10 rounded disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-chrome-400 transition-colors"
                                                            title="Move Up"
                                                        >
                                                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m18 15-6-6-6 6" /></svg>
                                                        </button>
                                                        <button
                                                            onClick={() => handleMoveQueue(q.entry.userId, 'down')}
                                                            disabled={q.position === queueTotal}
                                                            className="p-1.5 text-chrome-400 hover:text-white hover:bg-white/10 rounded disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-chrome-400 transition-colors"
                                                            title="Move Down"
                                                        >
                                                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg>
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}

                        {/* Pagination for waiting queue */}
                        {queueTotal > 0 && (
                            <div className="flex sm:flex-row flex-col items-center justify-between mt-4 gap-4">
                                <div className="text-sm text-chrome-500">
                                    Showing {((page - 1) * pageSize) + 1} to {Math.min(page * pageSize, queueTotal)} of {queueTotal} entries
                                </div>
                                <div className="flex items-center gap-2">
                                    <button
                                        onClick={() => setPage(p => Math.max(1, p - 1))}
                                        disabled={page === 1}
                                        className="px-3 py-1.5 text-sm font-medium border border-white/10 rounded hover:bg-white/5 disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
                                    >
                                        Previous
                                    </button>
                                    <div className="text-sm font-medium text-white px-3">
                                        Page {page} of {Math.max(1, Math.ceil(queueTotal / pageSize))}
                                    </div>
                                    <button
                                        onClick={() => setPage(p => Math.min(Math.ceil(queueTotal / pageSize), p + 1))}
                                        disabled={page >= Math.ceil(queueTotal / pageSize)}
                                        className="px-3 py-1.5 text-sm font-medium border border-white/10 rounded hover:bg-white/5 disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
                                    >
                                        Next
                                    </button>
                                </div>
                            </div>
                        )}
                    </>
                )}

                {/* Tab: Offered Queue */}
                {activeTab === "offered" && (
                    <>
                        {offeredPlayers.length === 0 ? (
                            <div className="text-center py-10 text-chrome-500">
                                <p className="text-sm">No players currently have an offered slot.</p>
                            </div>
                        ) : (
                            <div className="grid gap-2">
                                {offeredPlayers.map((q) => {
                                    const elapsed = q.entry.offeredAt ? Math.floor((queueTimestamp - new Date(q.entry.offeredAt).getTime()) / 1000) : 0
                                    const remaining = Math.max(0, server.offerTimeoutSecs - elapsed)
                                    const mins = Math.floor(remaining / 60)
                                    const secs = remaining % 60
                                    return (
                                        <div key={q.entry.userId} className="flex items-center justify-between px-4 py-3 rounded-lg bg-yellow-500/5 border border-yellow-500/20">
                                            <div className="flex items-center gap-3">
                                                <span className="px-2 py-1 bg-yellow-500/10 text-yellow-400 text-xs font-bold rounded border border-yellow-500/30">OFFERED</span>
                                                <div>
                                                    <div className="font-medium text-white text-sm">{q.user.name || "Unknown"}</div>
                                                    <div className="text-xs text-chrome-500 font-mono">
                                                        {q.user.steamHex && `steam:${q.user.steamHex}`}
                                                        {q.user.steamHex && q.user.discordId && ' · '}
                                                        {q.user.discordId && `discord:${q.user.discordId}`}
                                                    </div>
                                                </div>
                                            </div>
                                            <div className="text-right">
                                                <div className="text-sm font-mono text-yellow-400 font-bold">{mins}:{secs.toString().padStart(2, '0')}</div>
                                                <div className="text-xs text-chrome-500">to accept</div>
                                            </div>
                                        </div>
                                    )
                                })}
                            </div>
                        )}
                    </>
                )}

                {/* Tab: Waiting to Join Server (Accepted) */}
                {activeTab === "accepted" && (
                    <>
                        {acceptedPlayers.length === 0 ? (
                            <div className="text-center py-10 text-chrome-500">
                                <p className="text-sm">No players currently connecting to the server.</p>
                            </div>
                        ) : (
                            <div className="grid gap-2">
                                {acceptedPlayers.map((q) => {
                                    const elapsed = q.entry.acceptedAt ? Math.floor((queueTimestamp - new Date(q.entry.acceptedAt).getTime()) / 1000) : 0
                                    const remaining = Math.max(0, server.joinTimeoutSecs - elapsed)
                                    const mins = Math.floor(remaining / 60)
                                    const secs = remaining % 60
                                    return (
                                        <div key={q.entry.userId} className="flex items-center justify-between px-4 py-3 rounded-lg bg-green-500/5 border border-green-500/20">
                                            <div className="flex items-center gap-3">
                                                <span className="px-2 py-1 bg-green-500/10 text-green-400 text-xs font-bold rounded border border-green-500/30">JOINING</span>
                                                <div>
                                                    <div className="font-medium text-white text-sm">{q.user.name || "Unknown"}</div>
                                                    <div className="text-xs text-chrome-500 font-mono">
                                                        {q.user.steamHex && `steam:${q.user.steamHex}`}
                                                        {q.user.steamHex && q.user.discordId && ' · '}
                                                        {q.user.discordId && `discord:${q.user.discordId}`}
                                                    </div>
                                                </div>
                                            </div>
                                            <div className="text-right">
                                                <div className="text-sm font-mono text-green-400 font-bold">{mins}:{secs.toString().padStart(2, '0')}</div>
                                                <div className="text-xs text-chrome-500">to join</div>
                                            </div>
                                        </div>
                                    )
                                })}
                            </div>
                        )}
                    </>
                )}

                {/* Tab: Currently in Server (Connected) */}
                {activeTab === "connected" && (
                    <>
                        <div className="mb-4">
                            <input
                                type="text"
                                placeholder="Search name, id..."
                                value={connectedSearch}
                                onChange={(e) => setConnectedSearch(e.target.value)}
                                className="bg-black/40 border border-white/10 rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-brand-gold/50 w-48 transition-colors"
                            />
                        </div>

                        {connectedPlayers.length === 0 ? (
                            <div className="text-center py-10 text-chrome-500">
                                <p className="text-sm">No players currently in the server.</p>
                            </div>
                        ) : (
                            <div className="overflow-x-auto rounded-lg border border-white/5">
                                <table className="w-full text-sm text-left text-chrome-300">
                                    <thead className="text-xs uppercase bg-black/40 text-chrome-500 border-b border-white/5">
                                        <tr>
                                            <th className="px-4 py-3 font-medium tracking-wider">Player</th>
                                            <th className="px-4 py-3 font-medium tracking-wider">Steam Hex</th>
                                            <th className="px-4 py-3 font-medium tracking-wider text-right">Connected</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-white/5">
                                        {connectedPlayers.map((p, idx) => (
                                            <tr key={`${p.steamHex}-${idx}`} className="hover:bg-white/5 transition-colors">
                                                <td className="px-4 py-3">
                                                    <div className="font-medium text-white">{p.user?.name || "Unknown"}</div>
                                                    {p.user?.discordId && (
                                                        <div className="text-xs text-chrome-500 font-mono mt-0.5">discord:{p.user.discordId}</div>
                                                    )}
                                                </td>
                                                <td className="px-4 py-3">
                                                    <span className="font-mono text-chrome-400 text-sm">steam:{p.steamHex}</span>
                                                </td>
                                                <td className="px-4 py-3 text-right">
                                                    <span className="text-chrome-400" suppressHydrationWarning>
                                                        {Math.floor((queueTimestamp - new Date(p.connectedAt).getTime()) / 60000)}m ago
                                                    </span>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}

                        {/* Pagination for connected players */}
                        {connectedTotal > 0 && (
                            <div className="flex sm:flex-row flex-col items-center justify-between mt-4 gap-4">
                                <div className="text-sm text-chrome-500">
                                    Showing {((connectedPage - 1) * pageSize) + 1} to {Math.min(connectedPage * pageSize, connectedTotal)} of {connectedTotal} players
                                </div>
                                <div className="flex items-center gap-2">
                                    <button
                                        onClick={() => setConnectedPage(p => Math.max(1, p - 1))}
                                        disabled={connectedPage === 1}
                                        className="px-3 py-1.5 text-sm font-medium border border-white/10 rounded hover:bg-white/5 disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
                                    >
                                        Previous
                                    </button>
                                    <div className="text-sm font-medium text-white px-3">
                                        Page {connectedPage} of {Math.max(1, Math.ceil(connectedTotal / pageSize))}
                                    </div>
                                    <button
                                        onClick={() => setConnectedPage(p => Math.min(Math.ceil(connectedTotal / pageSize), p + 1))}
                                        disabled={connectedPage >= Math.ceil(connectedTotal / pageSize)}
                                        className="px-3 py-1.5 text-sm font-medium border border-white/10 rounded hover:bg-white/5 disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
                                    >
                                        Next
                                    </button>
                                </div>
                            </div>
                        )}
                    </>
                )}
            </div>

            {/* API Key Section */}
            <div className="bg-black/20 border border-white/10 rounded-lg p-6 mb-8 backdrop-blur-md">
                <h2 className="text-sm font-semibold text-chrome-400 uppercase tracking-wider mb-4">API Key</h2>
                <p className="text-xs text-chrome-500 mb-3">Use this key in your FiveM server&apos;s queue resource configuration.</p>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 sm:gap-3">
                    <code className="grow bg-black/40 border border-white/10 rounded px-4 py-2.5 text-sm font-mono text-chrome-200 select-all break-all">
                        {showKey ? server.apiKey : "•".repeat(32)}
                    </code>
                    <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                        <button
                            onClick={() => setShowKey(!showKey)}
                            className="shrink-0 px-4 py-2.5 text-sm text-chrome-400 hover:text-white border border-white/10 rounded hover:bg-white/5 transition-colors"
                        >
                            {showKey ? "Hide" : "Show"}
                        </button>
                        <button
                            onClick={copyApiKey}
                            className="shrink-0 px-4 py-2.5 text-sm text-chrome-400 hover:text-white border border-white/10 rounded hover:bg-white/5 transition-colors"
                        >
                            {copiedKey ? "Copied!" : "Copy"}
                        </button>
                        <button
                            onClick={() => setShowRegenKey(true)}
                            className="shrink-0 px-4 py-2.5 text-sm text-[#ff4d4f] hover:text-red-300 border border-brand-red/40 rounded hover:bg-brand-red/20 transition-colors"
                        >
                            Regenerate
                        </button>
                    </div>
                </div>
            </div>

            {/* Danger Zone */}
            <div className="border border-brand-red/20 bg-brand-red/5 rounded-lg p-6">
                <h2 className="text-sm font-semibold text-[#ff4d4f] uppercase tracking-wider mb-4">Danger Zone</h2>
                <div className="flex items-center justify-between">
                    <div>
                        <p className="text-sm text-chrome-300 font-medium">Delete this server</p>
                        <p className="text-xs text-chrome-500">Permanently remove this server and all its queues. Cannot be undone.</p>
                    </div>
                    <button
                        onClick={() => setShowDeleteServer(true)}
                        className="px-4 py-2.5 text-sm font-medium border border-brand-red/40 rounded bg-brand-red/20 text-[#ff4d4f] hover:bg-brand-red/40 hover:text-red-300 transition-colors"
                    >
                        Delete Server
                    </button>
                </div>
            </div>

            {/* ─── Add Power Tier Dialog ─── */}
            <Dialog
                isOpen={showAddQueue}
                onClose={() => { if (!isPending) { setShowAddQueue(false); setError(null) } }}
                title="Add Priority Power Tier"
                description="Configure a new priority tier. Players with the matching Discord role will be placed at this power level."
                footer={
                    <>
                        <button onClick={() => setShowAddQueue(false)} disabled={isPending} className="px-4 py-2 text-sm font-medium text-chrome-400 hover:text-white transition-colors disabled:opacity-50">Cancel</button>
                        <button onClick={handleAddQueue} disabled={isPending} className="px-4 py-2 text-sm font-medium bg-brand-gold hover:bg-brand-gold-light text-chrome-950 rounded transition-colors disabled:opacity-50">
                            {isPending ? "Adding..." : "Add Power Tier"}
                        </button>
                    </>
                }
            >
                <div className="flex flex-col gap-4">
                    <div>
                        <label className="text-sm font-medium text-chrome-300 block mb-1.5">Tier Name</label>
                        <input type="text" placeholder='e.g. "Staff", "VIP", "Regular"' value={queueName} onChange={(e) => setQueueName(e.target.value)} disabled={isPending}
                            className="w-full bg-black/40 border border-white/10 rounded px-3 py-2 text-white focus:outline-none focus:border-brand-gold/50 transition-colors disabled:opacity-50" />
                    </div>
                    <div>
                        <label className="text-sm font-medium text-chrome-300 block mb-1.5">Power Level (lower number = joins first)</label>
                        <input type="number" placeholder="1" value={queuePriority} onChange={(e) => setQueuePriority(e.target.value)} disabled={isPending} min={0}
                            className="w-full bg-black/40 border border-white/10 rounded px-3 py-2 text-white focus:outline-none focus:border-brand-gold/50 transition-colors disabled:opacity-50" />
                    </div>
                    <div>
                        <label className="text-sm font-medium text-chrome-300 block mb-1.5">Discord Role ID</label>
                        <input type="text" placeholder="e.g. 1417081725590179905" value={queueRoleId} onChange={(e) => setQueueRoleId(e.target.value)} disabled={isPending}
                            className="w-full bg-black/40 border border-white/10 rounded px-3 py-2 text-white font-mono focus:outline-none focus:border-brand-gold/50 transition-colors disabled:opacity-50" />
                        <p className="text-xs text-chrome-500 mt-1">Right-click the role in Discord Server Settings → Copy ID</p>
                    </div>
                    <div>
                        <label className="text-sm font-medium text-chrome-300 block mb-1.5">Reserved Slots</label>
                        <input type="number" placeholder="0" value={queueReservedSlots} onChange={(e) => setQueueReservedSlots(e.target.value)} disabled={isPending} min={0}
                            className="w-full bg-black/40 border border-white/10 rounded px-3 py-2 text-white focus:outline-none focus:border-brand-gold/50 transition-colors disabled:opacity-50" />
                        <p className="text-xs text-chrome-500 mt-1">Number of server slots allocated for this priority tier. Currently {queues.reduce((sum, q) => sum + q.reservedSlots, 0)} of {server.slots} slots allocated.</p>
                    </div>
                    {error && <p className="text-[#ff4d4f] text-sm bg-brand-red/20 border border-brand-red/40 p-2 rounded">{error}</p>}
                </div>
            </Dialog>

            {/* ─── Delete Power Tier Dialog ─── */}
            <Dialog
                isOpen={deleteQueueId !== null}
                onClose={() => { if (!isPending) setDeleteQueueId(null) }}
                title="Delete Power Tier"
                description="Are you sure you want to delete this priority tier? Players with this role will lose their priority position."
                footer={
                    <>
                        <button onClick={() => setDeleteQueueId(null)} disabled={isPending} className="px-4 py-2 text-sm font-medium text-chrome-400 hover:text-white transition-colors disabled:opacity-50">Cancel</button>
                        <button onClick={handleDeleteQueue} disabled={isPending} className="px-4 py-2 text-sm font-medium bg-brand-red hover:bg-red-800 text-white rounded transition-colors disabled:opacity-50">
                            {isPending ? "Deleting..." : "Delete Tier"}
                        </button>
                    </>
                }
            />

            {/* ─── Regenerate Key Dialog ─── */}
            <Dialog
                isOpen={showRegenKey}
                onClose={() => { if (!isPending) setShowRegenKey(false) }}
                title="Regenerate API Key"
                description="This will invalidate the current API key. Your FiveM server will stop working until you update it with the new key."
                footer={
                    <>
                        <button onClick={() => setShowRegenKey(false)} disabled={isPending} className="px-4 py-2 text-sm font-medium text-chrome-400 hover:text-white transition-colors disabled:opacity-50">Cancel</button>
                        <button onClick={handleRegenKey} disabled={isPending} className="px-4 py-2 text-sm font-medium bg-brand-red hover:bg-red-800 text-white rounded transition-colors disabled:opacity-50">
                            {isPending ? "Regenerating..." : "Confirm Regenerate"}
                        </button>
                    </>
                }
            />



            {/* ─── Delete Server Dialog ─── */}
            <Dialog
                isOpen={showDeleteServer}
                onClose={() => { if (!isPending) setShowDeleteServer(false) }}
                title="Delete Server"
                description={`Are you sure you want to permanently delete "${server.name}"? This will destroy all queue configurations. This action cannot be undone.`}
                footer={
                    <>
                        <button onClick={() => setShowDeleteServer(false)} disabled={isPending} className="px-4 py-2 text-sm font-medium text-chrome-400 hover:text-white transition-colors disabled:opacity-50">Cancel</button>
                        <button onClick={handleDeleteServer} disabled={isPending} className="px-4 py-2 text-sm font-medium bg-brand-red hover:bg-red-800 text-white rounded transition-colors disabled:opacity-50">
                            {isPending ? "Deleting..." : "Delete Server Forever"}
                        </button>
                    </>
                }
            />

            {/* ─── Edit Server Dialog ─── */}
            <Dialog
                isOpen={showEditServer}
                onClose={() => { if (!isPending) setShowEditServer(false) }}
                title="Edit Server"
                description="Update the server display name, slots, and access settings."
                footer={
                    <>
                        <button onClick={() => setShowEditServer(false)} disabled={isPending} className="px-4 py-2 text-sm font-medium text-chrome-400 hover:text-white transition-colors disabled:opacity-50">Cancel</button>
                        <button onClick={handleEditServer} disabled={isPending} className="px-4 py-2 text-sm font-medium bg-brand-gold hover:bg-brand-gold-light text-chrome-950 rounded transition-colors disabled:opacity-50">
                            {isPending ? "Saving..." : "Save Changes"}
                        </button>
                    </>
                }
            >
                <div className="flex flex-col gap-4">
                    <div>
                        <label className="text-sm font-medium text-chrome-300 block mb-1.5">Server Name</label>
                        <input type="text" value={editName} onChange={(e) => setEditName(e.target.value)} disabled={isPending}
                            className="w-full bg-black/40 border border-white/10 rounded px-3 py-2 text-white focus:outline-none focus:border-brand-gold/50 transition-colors disabled:opacity-50" />
                    </div>
                    <div>
                        <label className="text-sm font-medium text-chrome-300 block mb-1.5">Max Player Slots</label>
                        <input type="number" value={editSlots} onChange={(e) => setEditSlots(e.target.value)} disabled={isPending} min={1} max={1024}
                            className="w-full bg-black/40 border border-white/10 rounded px-3 py-2 text-white focus:outline-none focus:border-brand-gold/50 transition-colors disabled:opacity-50" />
                        {(() => {
                            const totalReserved = queues.reduce((sum, q) => sum + q.reservedSlots, 0)
                            const newSlots = parseInt(editSlots) || 0
                            if (totalReserved > 0 && newSlots > 0 && newSlots < totalReserved) {
                                return (
                                    <p className="text-xs text-red-400 mt-1">
                                        Cannot reduce below {totalReserved} — there are {totalReserved} reserved slots allocated across priority tiers.
                                    </p>
                                )
                            }
                            return null
                        })()}
                        <p className="text-xs text-chrome-500 mt-1">This must match your FiveM server&apos;s sv_maxclients. Mismatches can cause players to be offered slots but fail to join.</p>
                    </div>
                    <div className="border-t border-white/10 pt-4">
                        <div className="flex items-center justify-between mb-3">
                            <div>
                                <label className="text-sm font-medium text-chrome-300">Server Access</label>
                                <p className="text-xs text-chrome-500 mt-0.5">Control who can join the queue</p>
                            </div>
                            <button
                                onClick={() => setEditAllowlistEnabled(!editAllowlistEnabled)}
                                disabled={isPending}
                                className={`relative w-11 h-6 rounded-full transition-colors ${editAllowlistEnabled ? "bg-purple-500" : "bg-chrome-700"}`}
                            >
                                <span className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full transition-transform ${editAllowlistEnabled ? "translate-x-5" : ""}`} />
                            </button>
                        </div>
                        <div className="flex items-center gap-2 mb-3">
                            <span className={`px-2 py-1 text-xs font-semibold rounded border ${editAllowlistEnabled ? "bg-purple-500/10 text-purple-400 border-purple-500/30" : "bg-green-500/10 text-green-400 border-green-500/30"}`}>
                                {editAllowlistEnabled ? "Allowlist Only" : "Public Server"}
                            </span>
                        </div>
                        {editAllowlistEnabled && (
                            <div>
                                <label className="text-sm font-medium text-chrome-300 block mb-1.5">Allowlist Discord Role ID</label>
                                <input type="text" placeholder="e.g. 1417081725590179905" value={editAllowlistRoleId} onChange={(e) => setEditAllowlistRoleId(e.target.value)} disabled={isPending}
                                    className="w-full bg-black/40 border border-white/10 rounded px-3 py-2 text-white font-mono focus:outline-none focus:border-brand-gold/50 transition-colors disabled:opacity-50" />
                                <p className="text-xs text-chrome-500 mt-1">Only users with this Discord role can join the queue. Right-click the role in Discord → Copy ID.</p>
                            </div>
                        )}
                    </div>
                    <div className="border-t border-white/10 pt-4">
                        <div className="mb-3">
                            <label className="text-sm font-medium text-chrome-300">Maintenance Mode</label>
                            <p className="text-xs text-chrome-500 mt-0.5">
                                Online/offline status is controlled by the FiveM server automatically.
                                You can only toggle maintenance mode from here.
                            </p>
                        </div>
                        <div className="flex items-center gap-3 mb-3">
                            <button
                                type="button"
                                onClick={() => setEditMaintenance(!editMaintenance)}
                                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${editMaintenance ? "bg-amber-500" : "bg-white/10"}`}
                            >
                                <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${editMaintenance ? "translate-x-6" : "translate-x-1"}`} />
                            </button>
                            <span className={`text-sm font-medium ${editMaintenance ? "text-amber-400" : "text-chrome-400"}`}>
                                {editMaintenance ? "Maintenance Active" : "Maintenance Off"}
                            </span>
                        </div>
                        {editMaintenance && (
                            <div>
                                <label className="text-xs text-chrome-400 block mb-1">Dev Role ID (Discord)</label>
                                <input
                                    type="text"
                                    value={editDevRoleId}
                                    onChange={(e) => setEditDevRoleId(e.target.value)}
                                    placeholder="e.g. 1234567890"
                                    className="w-full bg-black/40 border border-white/10 rounded px-3 py-2 text-white font-mono focus:outline-none focus:border-brand-gold/50 transition-colors disabled:opacity-50" />
                                <p className="text-xs text-chrome-500 mt-1">Only users with this Discord role can join during maintenance. Right-click the role in Discord → Copy ID.</p>
                            </div>
                        )}
                    </div>
                    <div className="border-t border-white/10 pt-4">
                        <div className="mb-3">
                            <label className="text-sm font-medium text-chrome-300">Queue Timing</label>
                            <p className="text-xs text-chrome-500 mt-0.5">Configure timeout durations for queue offers and joins</p>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div>
                                <label className="text-xs font-medium text-chrome-400 block mb-1">Offer Timeout</label>
                                <div className="flex items-center gap-1.5">
                                    <input type="number" value={editOfferTimeout} onChange={(e) => setEditOfferTimeout(e.target.value)} disabled={isPending} min={10} max={600}
                                        className="w-full bg-black/40 border border-white/10 rounded px-3 py-2 text-white text-sm focus:outline-none focus:border-brand-gold/50 transition-colors disabled:opacity-50" />
                                    <span className="text-xs text-chrome-500 shrink-0">sec</span>
                                </div>
                                <p className="text-xs text-chrome-600 mt-0.5">Time to accept offer</p>
                            </div>
                            <div>
                                <label className="text-xs font-medium text-chrome-400 block mb-1">Join Timeout</label>
                                <div className="flex items-center gap-1.5">
                                    <input type="number" value={editJoinTimeout} onChange={(e) => setEditJoinTimeout(e.target.value)} disabled={isPending} min={60} max={3600}
                                        className="w-full bg-black/40 border border-white/10 rounded px-3 py-2 text-white text-sm focus:outline-none focus:border-brand-gold/50 transition-colors disabled:opacity-50" />
                                    <span className="text-xs text-chrome-500 shrink-0">sec</span>
                                </div>
                                <p className="text-xs text-chrome-600 mt-0.5">Time to join server</p>
                            </div>
                            <div>
                                <label className="text-xs font-medium text-chrome-400 block mb-1">Rejoin Window</label>
                                <div className="flex items-center gap-1.5">
                                    <input type="number" value={editRejoinWindow} onChange={(e) => setEditRejoinWindow(e.target.value)} disabled={isPending} min={0} max={3600}
                                        className="w-full bg-black/40 border border-white/10 rounded px-3 py-2 text-white text-sm focus:outline-none focus:border-brand-gold/50 transition-colors disabled:opacity-50" />
                                    <span className="text-xs text-chrome-500 shrink-0">sec</span>
                                </div>
                                <p className="text-xs text-chrome-600 mt-0.5">Rejoin priority window</p>
                            </div>
                        </div>
                    </div>
                    {error && <p className="text-[#ff4d4f] text-sm bg-brand-red/20 border border-brand-red/40 p-2 rounded">{error}</p>}
                </div>
            </Dialog>

            {/* ─── Edit Position Dialog ─── */}
            <Dialog
                isOpen={showEditPosition}
                onClose={() => { if (!isPending) setShowEditPosition(false) }}
                title="Edit Position"
                description={`Move player to an exact position (1 - ${queueTotal}).`}
                footer={
                    <>
                        <button onClick={() => setShowEditPosition(false)} disabled={isPending} className="px-4 py-2 text-sm font-medium text-chrome-400 hover:text-white transition-colors disabled:opacity-50">Cancel</button>
                        <button onClick={handleEditPositionSubmit} disabled={isPending} className="px-4 py-2 text-sm font-medium bg-brand-gold hover:bg-brand-gold-light text-chrome-950 rounded transition-colors disabled:opacity-50">
                            {isPending ? "Saving..." : "Save Position"}
                        </button>
                    </>
                }
            >
                <div>
                    <label className="text-sm font-medium text-chrome-300 block mb-1.5">Target Position</label>
                    <input type="number" min="1" max={queueTotal} value={editPosTarget} onChange={(e) => setEditPosTarget(e.target.value)} disabled={isPending}
                        className="w-full bg-black/40 border border-white/10 rounded px-3 py-2 text-white focus:outline-none focus:border-brand-gold/50 transition-colors disabled:opacity-50" />
                </div>
            </Dialog>

            {/* ─── Clear Queue Confirm Dialog ─── */}
            <Dialog
                isOpen={showClearConfirm}
                onClose={() => setShowClearConfirm(false)}
                title="Clear Entire Queue"
                description="Are you sure you want to clear the entire queue? All players will be removed. This action cannot be undone."
                footer={
                    <>
                        <button onClick={() => setShowClearConfirm(false)} className="px-4 py-2 text-sm font-medium text-chrome-400 hover:text-white transition-colors">Cancel</button>
                        <button onClick={handleClearQueue} className="px-4 py-2 text-sm font-medium bg-brand-red hover:bg-red-800 text-white rounded transition-colors">
                            Clear Queue
                        </button>
                    </>
                }
            />

            {/* ─── Error Dialog ─── */}
            <Dialog
                isOpen={showErrorDialog}
                onClose={() => setShowErrorDialog(false)}
                title="Error"
                description={errorDialogMessage}
                footer={
                    <button onClick={() => setShowErrorDialog(false)} className="px-4 py-2 text-sm font-medium bg-brand-gold hover:bg-brand-gold-light text-chrome-950 rounded transition-colors">
                        OK
                    </button>
                }
            />

            {/* ─── Edit Reserved Slots Dialog ─── */}
            <Dialog
                isOpen={editReservedQueueId !== null}
                onClose={() => { if (!isPending) { setEditReservedQueueId(null); setError(null) } }}
                title="Edit Reserved Slots"
                description={`Configure the number of reserved server slots for this priority tier. Currently ${queues.reduce((sum, q) => sum + q.reservedSlots, 0)} of ${server.slots} total slots are allocated across all tiers.`}
                footer={
                    <>
                        <button onClick={() => { setEditReservedQueueId(null); setError(null) }} disabled={isPending} className="px-4 py-2 text-sm font-medium text-chrome-400 hover:text-white transition-colors disabled:opacity-50">Cancel</button>
                        <button onClick={handleUpdateReservedSlots} disabled={isPending} className="px-4 py-2 text-sm font-medium bg-brand-gold hover:bg-brand-gold-light text-chrome-950 rounded transition-colors disabled:opacity-50">
                            {isPending ? "Saving..." : "Save"}
                        </button>
                    </>
                }
            >
                <div className="flex flex-col gap-4">
                    <div>
                        <label className="text-sm font-medium text-chrome-300 block mb-1.5">Reserved Slots</label>
                        <input type="number" min="0" max={server.slots} value={editReservedSlots} onChange={(e) => setEditReservedSlots(e.target.value)} disabled={isPending}
                            className="w-full bg-black/40 border border-white/10 rounded px-3 py-2 text-white focus:outline-none focus:border-brand-gold/50 transition-colors disabled:opacity-50" />
                        <p className="text-xs text-chrome-500 mt-1">Slots allocated for players with this priority tier.</p>
                    </div>
                    {error && <p className="text-[#ff4d4f] text-sm bg-brand-red/20 border border-brand-red/40 p-2 rounded">{error}</p>}
                </div>
            </Dialog>
        </>
    )
}
