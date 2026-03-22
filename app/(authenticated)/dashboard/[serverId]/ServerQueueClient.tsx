"use client"

import { useState, useEffect, useCallback, useRef } from "react"
import Link from "next/link"
import {
    MetallicCard,
    MetallicCardHeader,
    MetallicCardTitle,
    MetallicCardDescription,
    MetallicCardContent,
} from "@/components/MetallicCard"
import { useQueueWS, useQueueStatusFetcher } from "@/hooks/useQueueWS"

interface QueueEntry {
    id: string
    status: string
    priority: number
    queueName: string
    joinedAt: string
    offeredAt: string | null
    acceptedAt: string | null
    connectedAt: string | null
    position?: number
    totalInQueue?: number
    activePlayers?: number
    offerRemainingSeconds?: number | null
    joinRemainingSeconds?: number | null
}

interface PlayerSessionInfo {
    status: "connected" | "recently_disconnected"
    connectedAt: string
    disconnectedAt: string | null
    rejoinExpiresAt: string | null
}

interface Props {
    server: { id: string; name: string; slots: number; status: string }
    queueTypes: { name: string; priority: number }[]
    matchedQueue: { name: string; priority: number } | null
    hasRejoinPriority: boolean
    initialEntry: QueueEntry | null
    initialPlayerSession: PlayerSessionInfo | null
    hasSteamHex: boolean
}

export function ServerQueueClient({
    server,
    queueTypes,
    matchedQueue,
    hasRejoinPriority,
    initialEntry,
    initialPlayerSession,
    hasSteamHex,
}: Props) {
    const [entry, setEntry] = useState<QueueEntry | null>(initialEntry)
    const [playerSession, setPlayerSession] = useState<PlayerSessionInfo | null>(initialPlayerSession)
    const [actionLoading, setActionLoading] = useState<"join" | "leave" | "accept" | null>(null)
    const [error, setError] = useState<string | null>(null)
    const [serverStatus, setServerStatus] = useState(server.status)

    // ── Notification sound ──
    const NOTIF_KEY = `queue-notif-${server.id}`
    const [notifEnabled, setNotifEnabled] = useState(false)
    const audioRef = useRef<HTMLAudioElement | null>(null)
    const shouldPlayRef = useRef(false)  // desired state: should we be looping?
    const isPlayingRef = useRef(false)   // actual state: is audio currently playing?
    const unlockedRef = useRef(false)    // has user interacted to unlock audio?
    const replayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

    // Load notification preference from localStorage
    useEffect(() => {
        if (localStorage.getItem(NOTIF_KEY) === "true") setNotifEnabled(true)
    }, [NOTIF_KEY])

    // Create audio element once
    useEffect(() => {
        const audio = new Audio("/alert.mp3")
        audio.volume = 0.7

        audio.addEventListener("play", () => { isPlayingRef.current = true })
        audio.addEventListener("pause", () => { isPlayingRef.current = false })
        audio.addEventListener("ended", () => {
            isPlayingRef.current = false
            if (shouldPlayRef.current) {
                replayTimerRef.current = setTimeout(() => {
                    replayTimerRef.current = null
                    if (shouldPlayRef.current && !isPlayingRef.current) {
                        audio.currentTime = 0
                        audio.play().catch(() => { })
                    }
                }, 250) // ms pause between replays
            }
        })

        audioRef.current = audio
        return () => { audio.pause(); audio.src = "" }
    }, [])

    const startLoop = useCallback(() => {
        shouldPlayRef.current = true
        const audio = audioRef.current
        if (audio && !isPlayingRef.current) {
            audio.currentTime = 0
            audio.play().catch(() => { })
        }
    }, [])

    const stopLoop = useCallback(() => {
        shouldPlayRef.current = false
        if (replayTimerRef.current) {
            clearTimeout(replayTimerRef.current)
            replayTimerRef.current = null
        }
        const audio = audioRef.current
        if (audio) {
            audio.pause()
            audio.currentTime = 0
        }
    }, [])

    // Unlock audio on FIRST user interaction only. After unlock, start loop if needed.
    useEffect(() => {
        const unlock = () => {
            if (unlockedRef.current) return
            unlockedRef.current = true
            // If we should be playing, start now (user just clicked = autoplay allowed)
            if (shouldPlayRef.current) {
                startLoop()
            }
            document.removeEventListener("click", unlock, true)
            document.removeEventListener("keydown", unlock, true)
            document.removeEventListener("touchstart", unlock, true)
        }
        document.addEventListener("click", unlock, true)
        document.addEventListener("keydown", unlock, true)
        document.addEventListener("touchstart", unlock, true)
        return () => {
            document.removeEventListener("click", unlock, true)
            document.removeEventListener("keydown", unlock, true)
            document.removeEventListener("touchstart", unlock, true)
        }
    }, [startLoop])

    // React to status changes
    useEffect(() => {
        if (entry?.status === "offered" && notifEnabled) {
            startLoop()
        } else {
            stopLoop()
        }
    }, [entry?.status, notifEnabled, startLoop, stopLoop])

    const toggleNotification = () => {
        const next = !notifEnabled
        setNotifEnabled(next)
        localStorage.setItem(NOTIF_KEY, String(next))
        if (next && entry?.status === "offered") {
            startLoop()
        } else if (!next) {
            stopLoop()
        }
    }

    // Track when server data was last received for accurate countdown decrement
    const serverFetchTimeRef = useRef<number>(Date.now())

    // Fetch queue status (used for initial load and as WebSocket fallback)
    const handleData = useCallback((data: Record<string, unknown>) => {
        const entryData = data.entry as QueueEntry | null
        const sessionData = (data.playerSession as PlayerSessionInfo | null) ?? null
        serverFetchTimeRef.current = Date.now()
        if (entryData) {
            setEntry(entryData)
            setPlayerSession(null) // Clear session when entry exists
        } else {
            setEntry(null)
            setPlayerSession(sessionData)
        }
        // Keep server status in sync with live data
        if (typeof data.serverStatus === "string") {
            setServerStatus(data.serverStatus)
        }
    }, [])

    const pollFn = useQueueStatusFetcher(server.id, handleData)

    // Subscribe to WebSocket events — refetch on any queue change for this server
    useQueueWS(
        useCallback((event) => {
            if (event.serverId === server.id || !event.serverId) {
                // Instantly apply status from the event payload
                if (event.type === "server:status" && event.data?.status) {
                    const newStatus = event.data.status as string
                    setServerStatus(newStatus)
                    // When server goes down, clear queue/session state immediately
                    if (newStatus === "offline" || newStatus === "restarting") {
                        setEntry(null)
                        setPlayerSession(null)
                    }
                    // Don't poll — status is handled inline
                    return
                }
                // Only poll for full user-specific entry data — WS payload
                // doesn't include per-user queue position/offer details
                pollFn()
            }
        }, [server.id, pollFn]),
        pollFn,
        15000
    )

    // Unified countdown ticker — a single interval drives all countdowns,
    // avoiding synchronous setState in individual effects (react-hooks/set-state-in-effect).
    const [offerCountdown, setOfferCountdown] = useState<number | null>(null)
    const [joinCountdown, setJoinCountdown] = useState<number | null>(null)
    const [rejoinCountdown, setRejoinCountdown] = useState<number | null>(null)
    const [playTime, setPlayTime] = useState("")

    // Ref to always read the latest entry inside the interval callback
    const entryRef = useRef(entry)
    useEffect(() => { entryRef.current = entry }, [entry])

    const sessionRef = useRef(playerSession)
    useEffect(() => { sessionRef.current = playerSession }, [playerSession])

    // Track when the user connected — uses the server-provided connectedAt
    // timestamp so it survives page reloads instead of resetting to Date.now().
    const connectedAtRef = useRef<number | null>(null)
    useEffect(() => {
        if (entry?.status === "connected") {
            // Use the server-provided connectedAt, fall back to acceptedAt
            const ts = entry.connectedAt ?? entry.acceptedAt
            connectedAtRef.current = ts ? new Date(ts).getTime() : Date.now()
        } else {
            connectedAtRef.current = null
        }
    }, [entry?.status, entry?.connectedAt, entry?.acceptedAt])

    useEffect(() => {
        function tick() {
            const current = entryRef.current
            const session = sessionRef.current

            // Offer countdown (60 seconds)
            if (current?.status === "offered") {
                if (current.offerRemainingSeconds != null && current.offerRemainingSeconds > 0) {
                    // Use server-computed value and decrement locally
                    const serverFetchedAt = serverFetchTimeRef.current
                    const sinceFetch = Math.floor((Date.now() - serverFetchedAt) / 1000)
                    const remaining = Math.max(0, current.offerRemainingSeconds - sinceFetch)
                    setOfferCountdown(remaining)
                    if (remaining <= 0) setEntry(null)
                } else if (current.offeredAt) {
                    // Fallback to timestamp computation
                    const elapsed = Date.now() - new Date(current.offeredAt).getTime()
                    const remaining = Math.max(0, 60 - Math.floor(elapsed / 1000))
                    setOfferCountdown(remaining)
                    if (remaining <= 0) setEntry(null)
                } else {
                    setOfferCountdown(null)
                }
            } else {
                setOfferCountdown(null)
            }

            // Join countdown (8 minutes)
            if (current?.status === "accepted") {
                if (current.joinRemainingSeconds != null && current.joinRemainingSeconds > 0) {
                    // Use server-computed value and decrement locally
                    const serverFetchedAt = serverFetchTimeRef.current
                    const sinceFetch = Math.floor((Date.now() - serverFetchedAt) / 1000)
                    const remaining = Math.max(0, current.joinRemainingSeconds - sinceFetch)
                    setJoinCountdown(remaining)
                    if (remaining <= 0) setEntry(null)
                } else if (current.acceptedAt) {
                    // Fallback to timestamp computation
                    const elapsed = Date.now() - new Date(current.acceptedAt).getTime()
                    const remaining = Math.max(0, 8 * 60 - Math.floor(elapsed / 1000))
                    setJoinCountdown(remaining)
                    if (remaining <= 0) setEntry(null)
                } else {
                    setJoinCountdown(null)
                }
            } else {
                setJoinCountdown(null)
            }

            // Play time tracker
            if (current?.status === "connected" && connectedAtRef.current != null) {
                // Redis-backed connected status (client-side ref for accuracy)
                const elapsed = Date.now() - connectedAtRef.current
                const hours = Math.floor(elapsed / 3600000)
                const mins = Math.floor((elapsed % 3600000) / 60000)
                const secs = Math.floor((elapsed % 60000) / 1000)
                setPlayTime(
                    hours > 0
                        ? `${hours}h ${mins}m ${secs}s`
                        : mins > 0
                            ? `${mins}m ${secs}s`
                            : `${secs}s`
                )
            } else if (!current && session?.status === "connected") {
                // DB-backed session play time (no Redis entry)
                const elapsed = Date.now() - new Date(session.connectedAt).getTime()
                const hours = Math.floor(elapsed / 3600000)
                const mins = Math.floor((elapsed % 3600000) / 60000)
                const secs = Math.floor((elapsed % 60000) / 1000)
                setPlayTime(
                    hours > 0
                        ? `${hours}h ${mins}m ${secs}s`
                        : mins > 0
                            ? `${mins}m ${secs}s`
                            : `${secs}s`
                )
            } else {
                setPlayTime("")
            }

            // Reconnect countdown (recently disconnected, no queue entry)
            if (!current && session?.status === "recently_disconnected" && session.rejoinExpiresAt) {
                const remaining = Math.max(0, Math.floor((new Date(session.rejoinExpiresAt).getTime() - Date.now()) / 1000))
                setRejoinCountdown(remaining)
                if (remaining <= 0) setPlayerSession(null)
            } else {
                setRejoinCountdown(null)
            }
        }

        // Run the interval when there's an active entry or player session to track
        if (!entry && !playerSession) return

        tick()
        const interval = setInterval(tick, 1000)
        return () => clearInterval(interval)
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [entry?.status, entry?.offeredAt, entry?.acceptedAt, entry?.joinedAt, playerSession?.status])

    const joinQueue = async () => {
        setActionLoading("join")
        setError(null)
        try {
            const res = await fetch("/api/queue/join", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ serverId: server.id }),
            })
            const data = await res.json()
            if (!res.ok) {
                setError(data.error || "Failed to join queue")
                setActionLoading(null)
                return
            }
            setEntry(data.entry)
            setActionLoading(null) // Unlock the UI immediately
            // Fetch full status immediately
            await pollFn()
        } catch {
            setError("Failed to join queue")
            setActionLoading(null)
        }
    }

    const leaveQueue = async () => {
        setActionLoading("leave")
        setError(null)
        try {
            const res = await fetch("/api/queue/leave", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ serverId: server.id }),
            })
            if (!res.ok) {
                // If entry doesn't exist (server went down / already removed),
                // just clear the stale UI — this is a success from the user's POV
                if (res.status === 404) {
                    setEntry(null)
                    setError(null)
                    setActionLoading(null)
                    return
                }
                const data = await res.json()
                setError(data.error || "Failed to leave queue")
                setActionLoading(null)
                return
            }
            setEntry(null)
            setActionLoading(null)
        } catch {
            setError("Failed to leave queue")
            setActionLoading(null)
        }
    }

    const acceptOffer = async () => {
        setActionLoading("accept")
        setError(null)
        try {
            const res = await fetch("/api/queue/accept", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ serverId: server.id }),
            })
            const data = await res.json()
            if (!res.ok) {
                // If the entry no longer exists (server went down, offer expired, etc.)
                // clear the stale UI state instead of showing a confusing error
                if (res.status === 404 || res.status === 400) {
                    setEntry(null)
                    setError(null)
                    await pollFn()
                } else {
                    setError(data.error || "Failed to accept offer")
                }
                setActionLoading(null)
                return
            }
            setEntry(data.entry)
            setActionLoading(null)
            await pollFn()
        } catch {
            setError("Failed to accept offer")
            setActionLoading(null)
        }
    }

    const formatTime = (seconds: number) => {
        const mins = Math.floor(seconds / 60)
        const secs = seconds % 60
        return `${mins}:${secs.toString().padStart(2, "0")}`
    }

    // Determine user's queue type label
    const userQueueLabel = hasRejoinPriority
        ? "Rejoin Priority"
        : matchedQueue
            ? matchedQueue.name
            : "Normal"

    return (
        <>
            {/* Back link */}
            <div className="mb-6">
                <Link
                    href="/dashboard"
                    className="text-chrome-500 hover:text-white transition-colors text-sm"
                >
                    ← Back to Dashboard
                </Link>
            </div>

            {/* Server header */}
            <div className="mb-8">
                <h1 className="text-3xl font-bold tracking-tight text-white mb-2">
                    {server.name}
                </h1>
                <p className="text-chrome-400">
                    {server.slots} slots · Join the queue to play
                </p>
            </div>

            {/* Notification toggle */}
            <div className="mb-6 flex items-center justify-between bg-black/20 border border-white/10 rounded-lg px-4 py-3">
                <div className="flex items-center gap-2">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={notifEnabled ? "text-brand-gold" : "text-chrome-500"}>
                        <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
                        <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
                    </svg>
                    <span className="text-sm text-chrome-300">Queue offer sound</span>
                </div>
                <button
                    onClick={toggleNotification}
                    className={`relative w-11 h-6 rounded-full transition-colors ${notifEnabled ? "bg-brand-gold" : "bg-chrome-700"}`}
                >
                    <span className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full transition-transform ${notifEnabled ? "translate-x-5" : ""}`} />
                </button>
            </div>

            {/* Steam link required check */}
            {!hasSteamHex && (
                <div className="mb-6 bg-brand-gold/10 border border-brand-gold/30 rounded-lg p-4">
                    <p className="text-brand-gold text-sm font-medium">
                        You need to link your Steam account before joining a queue.
                    </p>
                    <Link
                        href="/dashboard"
                        className="text-brand-gold-light text-sm underline mt-1 inline-block"
                    >
                        Link Steam on Dashboard
                    </Link>
                </div>
            )}

            {/* Queue types available */}
            {queueTypes.length > 0 && (
                <div className="mb-6">
                    <h2 className="text-sm font-semibold text-chrome-400 uppercase tracking-wider mb-3">
                        Your Priority
                    </h2>
                    <div className="flex flex-wrap gap-2">
                        {queueTypes.map((qt) => (
                            <span
                                key={qt.name}
                                className="px-3 py-1.5 text-xs font-medium rounded border bg-brand-gold/10 text-brand-gold border-brand-gold/30"
                            >
                                {qt.name}
                                <svg className="inline-block ml-1 w-3.5 h-3.5 text-brand-gold" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
                            </span>
                        ))}
                    </div>
                    {hasRejoinPriority && (
                        <p className="text-xs text-brand-gold mt-2">
                            You have rejoin priority from a recent disconnect.
                        </p>
                    )}
                </div>
            )}

            {/* Queue status card */}
            <MetallicCard>
                <MetallicCardHeader>
                    <MetallicCardTitle className="text-xl">Queue</MetallicCardTitle>
                    <MetallicCardDescription>
                        Your queue type: {userQueueLabel}
                    </MetallicCardDescription>
                </MetallicCardHeader>
                <MetallicCardContent>
                    {/* Server offline/maintenance/restarting banner */}
                    {serverStatus === "offline" && (
                        <div className="mb-4 p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-center">
                            <p className="text-red-400 font-semibold flex items-center justify-center gap-1.5">
                                <span className="inline-block w-2.5 h-2.5 rounded-full bg-red-500" />
                                Server is Offline
                            </p>
                            <p className="text-red-400/70 text-sm mt-0.5">This server is currently unavailable.</p>
                        </div>
                    )}
                    {serverStatus === "restarting" && (
                        <div className="mb-4 p-3 rounded-lg bg-blue-500/10 border border-blue-500/30 text-center">
                            <p className="text-blue-400 font-semibold flex items-center justify-center gap-1.5">
                                <span className="relative flex h-2.5 w-2.5">
                                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75" />
                                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-blue-400" />
                                </span>
                                Server is Restarting
                            </p>
                            <p className="text-blue-400/70 text-sm mt-0.5">Please wait until the server is back online.</p>
                        </div>
                    )}
                    {serverStatus === "maintenance" && (
                        <div className="mb-4 p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-center">
                            <p className="text-amber-400 font-semibold flex items-center justify-center gap-1.5">
                                <span className="inline-block w-2.5 h-2.5 rounded-full bg-amber-500" />
                                Maintenance Mode
                            </p>
                            <p className="text-amber-400/70 text-sm mt-0.5">Only developers can join during maintenance.</p>
                        </div>
                    )}
                    {/* Not in queue, not playing */}
                    {!entry && !playerSession && (
                        <div className="text-center py-4">
                            <p className="text-chrome-400 mb-4">
                                {serverStatus === "offline"
                                    ? "Queue is disabled while the server is offline."
                                    : serverStatus === "restarting"
                                        ? "Server is restarting — queue will open when the server is back online."
                                        : serverStatus === "maintenance"
                                            ? "Maintenance mode — only developers with the required role can join."
                                            : "You are not in the queue. Click below to join."}
                            </p>
                            <button
                                onClick={joinQueue}
                                disabled={actionLoading !== null || !hasSteamHex || serverStatus === "offline" || serverStatus === "restarting"}
                                className="px-8 py-3 bg-brand-gold hover:bg-brand-gold-light text-chrome-950 font-bold rounded-lg transition-colors disabled:opacity-50"
                            >
                                {actionLoading === "join" ? "Joining..." : "Join Queue"}
                            </button>
                        </div>
                    )}

                    {/* Playing on server (DB session, no Redis entry) */}
                    {!entry && playerSession?.status === "connected" && (
                        <div className="text-center py-4">
                            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-green-500/10 border border-green-500/30 text-green-400 text-sm mb-4">
                                <span className="relative flex h-2 w-2">
                                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75" />
                                    <span className="relative inline-flex rounded-full h-2 w-2 bg-green-400" />
                                </span>
                                Playing on Server
                            </div>
                            <p className="text-3xl font-bold text-white mb-1">
                                {playTime || "0s"}
                            </p>
                            <p className="text-sm text-chrome-400">
                                Connected to {server.name}
                            </p>
                        </div>
                    )}

                    {/* Recently disconnected — reconnect available */}
                    {!entry && playerSession?.status === "recently_disconnected" && rejoinCountdown !== null && rejoinCountdown > 0 && (
                        <div className="text-center py-4">
                            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-400 text-sm mb-4">
                                <span className="relative flex h-2 w-2">
                                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75" />
                                    <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500" />
                                </span>
                                Reconnect Available
                            </div>
                            <p className="text-sm text-chrome-400 mb-2">
                                You were recently disconnected. Rejoin with top priority within:
                            </p>
                            <p className="text-3xl font-bold text-white font-mono mb-4">
                                {formatTime(rejoinCountdown)}
                            </p>
                            <button
                                onClick={joinQueue}
                                disabled={actionLoading !== null || !hasSteamHex}
                                className="px-8 py-3 bg-brand-gold hover:bg-brand-gold-light text-chrome-950 font-bold rounded-lg transition-colors disabled:opacity-50"
                            >
                                {actionLoading === "join" ? "Rejoining..." : "Rejoin Queue"}
                            </button>
                            <p className="text-xs text-chrome-500 mt-3">
                                You&apos;ll be placed at the front of the queue with reconnect priority.
                            </p>
                        </div>
                    )}

                    {/* Waiting in queue */}
                    {entry?.status === "waiting" && (
                        <div className="text-center py-4">
                            <p className="text-4xl font-bold text-white mb-1">
                                {entry.position ?? "—"}
                                <span className="text-chrome-500 text-lg font-normal">
                                    /{entry.totalInQueue ?? "—"}
                                </span>
                            </p>
                            <p className="text-sm text-chrome-400 mb-4">
                                Position in queue
                            </p>
                            <div className="flex items-center justify-center gap-2 mb-4">
                                <span className="relative flex h-2 w-2">
                                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-brand-gold opacity-75" />
                                    <span className="relative inline-flex rounded-full h-2 w-2 bg-brand-gold-light" />
                                </span>
                                <span className="text-sm text-chrome-400">Waiting for a slot...</span>
                            </div>
                            <button
                                onClick={leaveQueue}
                                disabled={actionLoading !== null}
                                className="px-6 py-2 text-sm text-chrome-400 hover:text-white border border-white/10 rounded hover:bg-white/5 transition-colors disabled:opacity-50"
                            >
                                {actionLoading === "leave" ? "Leaving..." : "Leave Queue"}
                            </button>
                        </div>
                    )}

                    {/* Slot offered */}
                    {entry?.status === "offered" && (
                        <div className="text-center py-4">
                            <div className="mb-4">
                                <p className="text-lg font-semibold text-brand-gold mb-1">
                                    A slot is available!
                                </p>
                                <p className="text-sm text-chrome-400">
                                    Accept within{" "}
                                    <span className="text-white font-mono font-bold">
                                        {offerCountdown !== null ? formatTime(offerCountdown) : "—"}
                                    </span>
                                </p>
                            </div>
                            <div className="flex items-center justify-center gap-3">
                                <button
                                    onClick={acceptOffer}
                                    disabled={actionLoading !== null}
                                    className="px-8 py-3 bg-brand-gold hover:bg-brand-gold-light text-chrome-950 font-bold rounded-lg transition-colors disabled:opacity-50"
                                >
                                    {actionLoading === "accept" ? "Accepting..." : "Accept & Join"}
                                </button>
                                <button
                                    onClick={leaveQueue}
                                    disabled={actionLoading !== null}
                                    className="px-6 py-3 text-sm text-chrome-400 hover:text-white border border-white/10 rounded-lg hover:bg-white/5 transition-colors disabled:opacity-50"
                                >
                                    Decline
                                </button>
                            </div>
                        </div>
                    )}

                    {/* Accepted - waiting for FiveM connection */}
                    {entry?.status === "accepted" && (
                        <div className="text-center py-4">
                            <p className="text-lg font-semibold text-brand-gold mb-2">
                                Slot Reserved!
                            </p>
                            <p className="text-sm text-chrome-400 mb-1">
                                Connect to the FiveM server now.
                            </p>
                            <p className="text-sm text-chrome-400 mb-4">
                                Time remaining:{" "}
                                <span className="text-white font-mono font-bold">
                                    {joinCountdown !== null ? formatTime(joinCountdown) : "—"}
                                </span>
                            </p>
                            <div className="bg-black/30 rounded-lg p-3 text-xs text-chrome-500 mb-4">
                                Open FiveM and connect to the server. Your slot will be held for 8 minutes.
                            </div>
                            <button
                                onClick={leaveQueue}
                                disabled={actionLoading !== null}
                                className="px-6 py-2 text-sm text-chrome-400 hover:text-white border border-white/10 rounded hover:bg-white/5 transition-colors disabled:opacity-50"
                            >
                                Cancel
                            </button>
                        </div>
                    )}

                    {/* Connected - playing */}
                    {entry?.status === "connected" && (
                        <div className="text-center py-4">
                            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-green-500/10 border border-green-500/30 text-green-400 text-sm mb-4">
                                <span className="relative flex h-2 w-2">
                                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75" />
                                    <span className="relative inline-flex rounded-full h-2 w-2 bg-green-400" />
                                </span>
                                Connected
                            </div>
                            <p className="text-3xl font-bold text-white mb-1">
                                {playTime || "0s"}
                            </p>
                            <p className="text-sm text-chrome-400">
                                Play time
                            </p>
                        </div>
                    )}

                    {error && (
                        <p className="text-[#ff4d4f] text-sm bg-brand-red/20 border border-brand-red/40 p-2 rounded mt-4 text-center">
                            {error}
                        </p>
                    )}
                </MetallicCardContent>
            </MetallicCard>
        </>
    )
}
