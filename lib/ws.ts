import type { Server as SocketIOServer } from "socket.io"

/**
 * Get the Socket.IO server instance stored by the custom server.
 * Returns null if not running under the custom server (e.g. during build).
 */
export function getIO(): SocketIOServer | null {
    return (globalThis as unknown as { __socketIO?: SocketIOServer }).__socketIO ?? null
}
