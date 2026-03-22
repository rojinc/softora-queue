"use client"

import { useEffect, useRef, useCallback, useState } from "react"
import { io, type Socket } from "socket.io-client"

const WS_RECONNECT_DELAY_MS = 3000

export interface QueueEvent {
    type: "queue:update" | "queue:offer" | "server:status"
    serverId: string
    userId?: string
    data?: Record<string, unknown>
    /** Enriched payload from the server — clients can apply this directly */
    payload?: {
        playerCount?: number
        queueCount?: number
        status?: string
    }
}

/**
 * Hook that subscribes to real-time queue events via WebSocket (Socket.IO).
 * Falls back to polling only when the WebSocket connection is down.
 *
 * WS events now carry enriched payload data (playerCount, queueCount, status)
 * so components can update state directly without making HTTP re-fetches.
 *
 * @param onEvent - Callback fired for each incoming queue event.
 * @param fallbackPollFn - Optional polling function called at `fallbackIntervalMs` when WS is unavailable.
 * @param fallbackIntervalMs - Polling interval in ms when WS is down (default: 15000).
 */
export function useQueueWS(
    onEvent: (event: QueueEvent) => void,
    fallbackPollFn?: () => Promise<void>,
    fallbackIntervalMs = 15000
) {
    const onEventRef = useRef(onEvent)
    const fallbackRef = useRef(fallbackPollFn)

    useEffect(() => {
        onEventRef.current = onEvent
    }, [onEvent])

    useEffect(() => {
        fallbackRef.current = fallbackPollFn
    }, [fallbackPollFn])

    const [connected, setConnected] = useState(false)

    useEffect(() => {
        let socket: Socket | null = null
        let fallbackInterval: ReturnType<typeof setInterval> | null = null
        let closed = false

        // Always do an initial fetch to populate data immediately
        fallbackRef.current?.()

        function startFallbackPolling() {
            if (fallbackInterval || !fallbackRef.current) return
            fallbackRef.current()
            fallbackInterval = setInterval(() => {
                fallbackRef.current?.()
            }, fallbackIntervalMs)
        }

        function stopFallbackPolling() {
            if (fallbackInterval) {
                clearInterval(fallbackInterval)
                fallbackInterval = null
            }
        }

        function connect() {
            if (closed) return

            socket = io({
                path: "/api/ws",
                transports: ["websocket", "polling"],
                reconnectionDelay: WS_RECONNECT_DELAY_MS,
            })

            socket.on("connect", () => {
                setConnected(true)
                // WS connected — stop fallback polling entirely.
                // Events carry enriched payloads, so no background poll needed.
                stopFallbackPolling()
            })

            socket.on("queue:event", (event: QueueEvent) => {
                onEventRef.current(event)
            })

            socket.on("disconnect", () => {
                setConnected(false)
                startFallbackPolling()
            })

            socket.on("connect_error", () => {
                setConnected(false)
                startFallbackPolling()
            })
        }

        connect()

        return () => {
            closed = true
            socket?.disconnect()
            stopFallbackPolling()
        }
    }, [fallbackIntervalMs])

    return { connected }
}

/**
 * Hook that provides a stable callback wrapper for fetching queue status.
 * Used as a fallback poll function when WebSocket is unavailable.
 */
export function useQueueStatusFetcher(
    serverId: string | null,
    onData: (data: Record<string, unknown>) => void
) {
    const onDataRef = useRef(onData)

    useEffect(() => {
        onDataRef.current = onData
    }, [onData])

    return useCallback(async () => {
        try {
            const url = serverId
                ? `/api/queue/status?serverId=${encodeURIComponent(serverId)}`
                : "/api/queue/status"
            const res = await fetch(url)
            if (!res.ok) return
            const data = await res.json()
            onDataRef.current(data)
        } catch {
            // Silently continue
        }
    }, [serverId])
}
