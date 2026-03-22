import { EventEmitter } from "events"
import { getRedis } from "@/lib/redis"
import { getIO } from "@/lib/ws"

/**
 * Queue event types pushed to WebSocket clients.
 */
export interface QueueEvent {
    type: "queue:update" | "queue:offer" | "server:status"
    serverId: string
    /** userId is set for user-targeted events (offer, personal status update) */
    userId?: string
    data?: Record<string, unknown>
    /** Enriched payload so clients can update state directly without re-fetching */
    payload?: {
        playerCount?: number
        queueCount?: number
        status?: string
    }
}

/**
 * In-memory fallback event bus for single-instance deployments without Redis.
 * When Redis is available, events are published via pub/sub instead.
 *
 * Anchored to globalThis so the same emitter survives Next.js HMR re-imports
 * in development mode. Without this, a module re-evaluation creates a new
 * EventEmitter — breaking the subscriber → emitter → WS forwarder chain.
 */
const g = globalThis as unknown as {
    __softoraLocalEmitter?: EventEmitter
    __softoraWSForwarder?: boolean
}
if (!g.__softoraLocalEmitter) {
    g.__softoraLocalEmitter = new EventEmitter()
    g.__softoraLocalEmitter.setMaxListeners(1000)
}
const localEmitter = g.__softoraLocalEmitter

const CHANNEL = "softora:queue:events"

/**
 * Set up WebSocket forwarding: subscribe to queue events and emit via Socket.IO.
 * Called lazily on first publish.
 */
function ensureWSForwarder(): void {
    if (g.__softoraWSForwarder) return
    const io = getIO()
    if (!io) return
    g.__softoraWSForwarder = true

    subscribeQueueEvents((event) => {
        if (event.userId) {
            io.to(`user:${event.userId}`).emit("queue:event", event)
        } else {
            io.emit("queue:event", event)
        }
    })
}

/**
 * Publish a queue event. Uses Redis pub/sub if available, otherwise in-memory EventEmitter.
 * Also forwards events to WebSocket clients via Socket.IO.
 */
export async function publishQueueEvent(event: QueueEvent): Promise<void> {
    await ensureRedisForwarder()
    ensureWSForwarder()

    const redis = await getRedis()
    const payload = JSON.stringify(event)

    if (redis) {
        try {
            await redis.publish(CHANNEL, payload)
            return
        } catch {
            // Fall through to local emitter
        }
    }

    localEmitter.emit(CHANNEL, payload)
}

/**
 * Callback type for queue event subscription.
 */
type EventCallback = (event: QueueEvent) => void

/**
 * Subscribe to queue events. Returns an unsubscribe function.
 * Uses Redis pub/sub if available, otherwise in-memory EventEmitter.
 */
export function subscribeQueueEvents(callback: EventCallback): () => void {
    const handler = (payload: string) => {
        try {
            const event = JSON.parse(payload) as QueueEvent
            callback(event)
        } catch {
            // Ignore malformed events
        }
    }

    localEmitter.on(CHANNEL, handler)

    return () => {
        localEmitter.off(CHANNEL, handler)
    }
}

/**
 * Forward Redis pub/sub messages to the local emitter.
 * Called once to ensure multi-instance event delivery.
 * State is anchored to globalThis to survive HMR re-imports.
 */
const rg = globalThis as unknown as {
    __softoraRedisForwarder?: boolean
    __softoraRedisForwarderPromise?: Promise<void> | null
}

export function ensureRedisForwarder(): Promise<void> {
    if (rg.__softoraRedisForwarder) return Promise.resolve()
    if (rg.__softoraRedisForwarderPromise) return rg.__softoraRedisForwarderPromise

    rg.__softoraRedisForwarderPromise = (async () => {
        const { getSubscriber } = await import("@/lib/redis")
        const sub = await getSubscriber()
        if (!sub) {
            rg.__softoraRedisForwarderPromise = null
            return
        }

        try {
            await sub.subscribe(CHANNEL)
            rg.__softoraRedisForwarder = true

            sub.on("message", (_channel: string, message: string) => {
                localEmitter.emit(CHANNEL, message)
            })
        } catch (err: unknown) {
            console.error("[queue-events] Redis subscription failed:", err)
            // Reset so next call retries
            rg.__softoraRedisForwarderPromise = null
        }
    })()

    return rg.__softoraRedisForwarderPromise
}
