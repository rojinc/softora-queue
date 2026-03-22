"use client"

import { useState, useTransition, useCallback } from "react"
import { useRouter } from "next/navigation"
import { Dialog } from "@/components/ui/Dialog"
import { createServer } from "./actions"
import { getServerLiveStatus } from "./queue-actions"
import { useQueueWS } from "@/hooks/useQueueWS"

interface Server {
    id: string
    name: string
    slots: number
    status: string
    createdAt: Date
    _count: { queues: number }
}

export function ServersListClient({ servers }: { servers: Server[] }) {
    const router = useRouter()
    const [showCreate, setShowCreate] = useState(false)
    const [name, setName] = useState("")
    const [slots, setSlots] = useState("64")
    const [error, setError] = useState<string | null>(null)
    const [isPending, startTransition] = useTransition()

    // Live status map: serverId → status string
    const [statusMap, setStatusMap] = useState<Record<string, string>>(() => {
        const m: Record<string, string> = {}
        for (const s of servers) m[s.id] = s.status
        return m
    })

    const refreshStatuses = useCallback(async () => {
        try {
            const results = await Promise.all(
                servers.map((s) => getServerLiveStatus(s.id))
            )
            const m: Record<string, string> = {}
            servers.forEach((s, i) => { m[s.id] = results[i].status })
            setStatusMap(m)
        } catch { /* ignore */ }
    }, [servers])

    // Use WebSocket for instant status updates + polling fallback
    useQueueWS(
        useCallback((event) => {
            if (event.type === "server:status" && event.data?.status) {
                setStatusMap((prev) => ({
                    ...prev,
                    [event.serverId]: event.data!.status as string,
                }))
            }
        }, []),
        refreshStatuses,
        15000
    )

    const handleCreate = () => {
        setError(null)
        if (!name.trim()) { setError("Server name is required."); return }

        startTransition(async () => {
            try {
                await createServer(name.trim(), parseInt(slots) || 64)
                setShowCreate(false)
                setName("")
                setSlots("64")
            } catch (e) {
                setError(e instanceof Error ? e.message : "An error occurred")
            }
        })
    }

    return (
        <>
            <div className="flex justify-end mb-4">
                <button
                    onClick={() => setShowCreate(true)}
                    className="px-5 py-2.5 bg-brand-gold hover:bg-brand-gold-light text-chrome-950 font-bold rounded shadow-lg transition-colors text-sm"
                >
                    + Create Server
                </button>
            </div>

            {servers.length === 0 ? (
                <div className="text-center py-16 text-chrome-500">
                    <p className="text-lg font-medium">No servers yet</p>
                    <p className="text-sm mt-1">Create your first server to get started.</p>
                </div>
            ) : (
                <div className="overflow-hidden rounded-lg border border-white/10 bg-black/20 backdrop-blur-md overflow-x-auto">
                    <table className="w-full text-sm text-left text-chrome-300">
                        <thead className="text-xs uppercase bg-black/40 text-chrome-500 border-b border-brand-gold/20">
                            <tr>
                                <th className="px-4 sm:px-6 py-4 font-medium tracking-wider">Server Name</th>
                                <th className="px-4 sm:px-6 py-4 font-medium tracking-wider">Status</th>
                                <th className="px-4 sm:px-6 py-4 font-medium tracking-wider">Slots</th>
                                <th className="px-4 sm:px-6 py-4 font-medium tracking-wider hidden sm:table-cell">Queues</th>
                                <th className="px-4 sm:px-6 py-4 font-medium tracking-wider hidden sm:table-cell">Created</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-white/5">
                            {servers.map((server) => (
                                <tr
                                    key={server.id}
                                    onClick={() => router.push(`/admin/servers/${server.id}`)}
                                    className="hover:bg-white/5 cursor-pointer transition-colors"
                                >
                                    <td className="px-4 sm:px-6 py-4 font-medium text-white">
                                        {server.name}
                                    </td>
                                    <td className="px-4 sm:px-6 py-4">
                                        {(() => {
                                            const st = statusMap[server.id] || server.status
                                            const cfg = st === "online"
                                                ? { bg: "bg-green-500/10", text: "text-green-400", border: "border-green-500/30", dot: "bg-green-400", label: "Online" }
                                                : st === "offline"
                                                    ? { bg: "bg-red-500/10", text: "text-red-400", border: "border-red-500/30", dot: "bg-red-400", label: "Offline" }
                                                    : st === "restarting"
                                                        ? { bg: "bg-blue-500/10", text: "text-blue-400", border: "border-blue-500/30", dot: "bg-blue-400", label: "Restarting" }
                                                        : { bg: "bg-amber-500/10", text: "text-amber-400", border: "border-amber-500/30", dot: "bg-amber-400", label: "Maintenance" }
                                            return (
                                                <span className={`inline-flex items-center gap-1 px-2 py-0.5 text-xs font-semibold rounded border ${cfg.bg} ${cfg.text} ${cfg.border}`}>
                                                    <span className={`inline-block w-1.5 h-1.5 rounded-full ${cfg.dot}`} />
                                                    {cfg.label}
                                                </span>
                                            )
                                        })()}
                                    </td>
                                    <td className="px-4 sm:px-6 py-4">
                                        {server.slots}
                                    </td>
                                    <td className="px-4 sm:px-6 py-4 hidden sm:table-cell">
                                        <span className="px-2 py-1 bg-brand-gold/10 text-brand-gold text-xs font-semibold rounded border border-brand-gold/30">
                                            {server._count.queues}
                                        </span>
                                    </td>
                                    <td className="px-4 sm:px-6 py-4 text-chrome-500 hidden sm:table-cell">
                                        {new Date(server.createdAt).toLocaleDateString()}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}

            <Dialog
                isOpen={showCreate}
                onClose={() => { if (!isPending) { setShowCreate(false); setError(null) } }}
                title="Create New Server"
                description="Configure a new FiveM server with a display name and max player slots."
                footer={
                    <>
                        <button
                            onClick={() => setShowCreate(false)}
                            disabled={isPending}
                            className="px-4 py-2 text-sm font-medium text-chrome-400 hover:text-white transition-colors disabled:opacity-50"
                        >
                            Cancel
                        </button>
                        <button
                            onClick={handleCreate}
                            disabled={isPending}
                            className="px-4 py-2 text-sm font-medium bg-brand-gold hover:bg-brand-gold-light text-chrome-950 rounded transition-colors disabled:opacity-50"
                        >
                            {isPending ? "Creating..." : "Create Server"}
                        </button>
                    </>
                }
            >
                <div className="flex flex-col gap-4">
                    <div>
                        <label className="text-sm font-medium text-chrome-300 block mb-1.5">Server Name</label>
                        <input
                            type="text"
                            placeholder="e.g. Main RP"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            disabled={isPending}
                            className="w-full bg-black/40 border border-white/10 rounded px-3 py-2 text-white focus:outline-none focus:border-brand-gold/50 transition-colors disabled:opacity-50"
                        />
                    </div>
                    <div>
                        <label className="text-sm font-medium text-chrome-300 block mb-1.5">Max Player Slots</label>
                        <input
                            type="number"
                            placeholder="64"
                            value={slots}
                            onChange={(e) => setSlots(e.target.value)}
                            disabled={isPending}
                            min={1}
                            max={1024}
                            className="w-full bg-black/40 border border-white/10 rounded px-3 py-2 text-white focus:outline-none focus:border-brand-gold/50 transition-colors disabled:opacity-50"
                        />
                    </div>
                    {error && (
                        <p className="text-[#ff4d4f] text-sm bg-brand-red/20 border border-brand-red/40 p-2 rounded">
                            {error}
                        </p>
                    )}
                </div>
            </Dialog>
        </>
    )
}
