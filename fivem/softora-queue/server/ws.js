/**
 * Softora Queue — WebSocket Connection Manager
 *
 * Manages a persistent Socket.IO connection to the Softora Queue web panel.
 * Authenticates with the server's API key and auto-reconnects on disconnect.
 *
 * Other modules use SoftoraWS.emit() and SoftoraWS.emitWithAck() to send events.
 */

// eslint-disable-next-line @typescript-eslint/no-require-imports -- FiveM runtime scripts use CommonJS globals
const { io } = require("socket.io-client")

// Config is loaded from config.js (reads convars set by config.lua)
const apiUrl = Config.ApiUrl
const wsBridgeUrl = Config.WsBridgeUrl
const apiKey = Config.ApiKey

let socket = null
let connected = false

/**
 * Initialize the Socket.IO connection.
 * Called once on resource start.
 */
function connect() {
    if (!apiKey || apiKey === "CHANGE_ME") {
        console.log("[softora-ws] Cannot connect: ApiKey not configured")
        return
    }

    // Determine connection target and path
    // If WsBridgeUrl is set, connect to the standalone bridge (path: /ws)
    // Otherwise, connect to the main server (path: /api/ws)
    const targetUrl = wsBridgeUrl || apiUrl
    const socketPath = wsBridgeUrl ? "/ws" : "/api/ws"

    if (!targetUrl) {
        console.log("[softora-ws] Cannot connect: No URL configured")
        return
    }

    // Prevent duplicate connections — disconnect existing socket first
    if (socket) {
        socket.removeAllListeners()
        socket.disconnect()
        socket = null
        connected = false
    }

    // Build the Socket.IO connection URL
    // Strip trailing slash from base URL
    const baseUrl = targetUrl.replace(/\/$/, "")

    socket = io(`${baseUrl}/fivem`, {
        path: socketPath,
        transports: ["websocket", "polling"],
        auth: { apiKey },
        reconnection: true,
        reconnectionDelay: 2000,
        reconnectionDelayMax: 10000,
        reconnectionAttempts: Infinity, // Never stop trying
        timeout: 10000,
    })

    let disconnectLogged = false

    socket.on("connect", () => {
        connected = true
        disconnectLogged = false
        console.log("[softora-ws] Connected to web panel via WebSocket")
    })

    socket.on("disconnect", (reason) => {
        connected = false
        if (!disconnectLogged) {
            disconnectLogged = true
            console.log(`[softora-ws] Disconnected from web panel: ${reason}`)
        }
    })

    socket.on("connect_error", (err) => {
        connected = false
        if (!disconnectLogged) {
            disconnectLogged = true
            console.log(`[softora-ws] Connection error: ${err.message}`)
        }
    })

    socket.on("reconnect", (attempt) => {
        console.log(`[softora-ws] Reconnected after ${attempt} attempt(s)`)
    })
}

/**
 * Emit an event (fire-and-forget).
 * @param {string} event - Event name
 * @param {object} data - Event payload
 */
function emit(event, data) {
    if (!socket || !connected) {
        // Fall back to HTTP if WS is not connected
        return false
    }
    socket.emit(event, data)
    return true
}

/**
 * Emit an event and wait for an acknowledgement response.
 * Used for request-response patterns like check-player.
 * @param {string} event - Event name
 * @param {object} data - Event payload
 * @param {number} timeoutMs - Timeout in ms (default: 10000)
 * @returns {Promise<object>} Server response
 */
function emitWithAck(event, data, timeoutMs = 10000) {
    return new Promise((resolve, reject) => {
        if (!socket || !connected) {
            return reject(new Error("Not connected"))
        }
        socket.timeout(timeoutMs).emitWithAck(event, data)
            .then(resolve)
            .catch(reject)
    })
}

/**
 * Check if the WebSocket is currently connected.
 * @returns {boolean}
 */
function isConnected() {
    return connected
}

/**
 * Disconnect the socket (called on resource stop).
 */
function disconnect() {
    if (socket) {
        socket.disconnect()
        socket = null
        connected = false
    }
}

// Export as global for other FiveM server scripts
globalThis.SoftoraWS = {
    connect,
    emit,
    emitWithAck,
    isConnected,
    disconnect,
}
