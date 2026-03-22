/**
 * Softora Queue — Heartbeat
 *
 * Periodically sends the full player list to the web panel via WebSocket.
 * Falls back to HTTP when the WebSocket connection is unavailable.
 *
 * This catches ghost sessions (players who crashed without triggering
 * playerDropped) and keeps player counts accurate.
 */

/**
 * Collect all connected players' steam hex identifiers.
 * @returns {string[]} Array of steamHex strings (without "steam:" prefix)
 */
function collectConnectedPlayers() {
    const players = []
    const numPlayers = GetNumPlayerIndices()

    for (let i = 0; i < numPlayers; i++) {
        const playerId = GetPlayerFromIndex(i)
        const numIdentifiers = GetNumPlayerIdentifiers(playerId)

        for (let j = 0; j < numIdentifiers; j++) {
            const id = GetPlayerIdentifier(playerId, j)
            if (id && id.startsWith("steam:")) {
                players.push(id.slice(6).toLowerCase())
                break
            }
        }
    }

    return players
}

// Track last logged error to avoid spamming the console
let lastHeartbeatError = null

/**
 * Log a heartbeat error only once per unique error state.
 * Resets when the error changes or heartbeat succeeds.
 */
function logHeartbeatOnce(msg) {
    if (lastHeartbeatError === msg) return
    lastHeartbeatError = msg
    console.log(msg)
}

/**
 * Send a heartbeat.
 * Tries WebSocket first, falls back to HTTP.
 */
function sendHeartbeat() {
    const players = collectConnectedPlayers()

    if (Config.Debug) {
        console.log(`[softora-queue] Heartbeat: ${players.length} players connected`)
    }

    // Try WebSocket first (instant)
    if (SoftoraWS.isConnected()) {
        SoftoraWS.emit("fivem:heartbeat", { players })
        lastHeartbeatError = null
        if (Config.Debug) {
            console.log("[softora-queue] Heartbeat sent via WS")
        }
        return
    }

    // Fallback to HTTP
    const url = SoftoraHTTP.Url("/api/server/heartbeat")
    SoftoraHTTP.Post(url, {
        apiKey: Config.ApiKey,
        players,
    }, (statusCode, body) => {
        if (!statusCode || statusCode === 0) {
            logHeartbeatOnce("[softora-queue] Heartbeat failed: WS disconnected & API unreachable")
            return
        }

        if (statusCode === 403) {
            logHeartbeatOnce("[softora-queue] Heartbeat failed: Invalid API key")
            return
        }

        let data = null
        try {
            data = SoftoraHTTP.ParseJSON(body)
        } catch {
            // Ignore malformed JSON
        }

        if (data && statusCode >= 200 && statusCode < 300) {
            lastHeartbeatError = null
            if (Config.Debug) {
                console.log(
                    `[softora-queue] Heartbeat OK — players: ${data.playerCount || "?"}/${data.maxSlots || "?"}, queue: ${data.queueCount || "?"}, ghosts closed: ${data.ghostsClosed || 0}`
                )
            }

            if (data.ghostsClosed && data.ghostsClosed > 0) {
                console.log(`[softora-queue] Heartbeat cleaned ${data.ghostsClosed} ghost session(s)`)
            }
        } else {
            logHeartbeatOnce(`[softora-queue] Heartbeat error: HTTP ${statusCode}`)
        }
    })
}

// ─── Heartbeat Loop ─────────────────────────────────────────────────

let heartbeatInterval = null

setTimeout(async () => {
    // Wait for resource and WS to initialize
    await new Promise((resolve) => setTimeout(resolve, 5000))

    if (Config.ApiKey === "CHANGE_ME") return

    // Send initial heartbeat
    console.log("[softora-queue] Sending initial heartbeat...")
    sendHeartbeat()

    // Periodic heartbeat loop
    const intervalMs = (Config.HeartbeatInterval || 5) * 1000
    heartbeatInterval = setInterval(() => {
        sendHeartbeat()
    }, intervalMs)
}, 0)

// Clean up heartbeat interval on resource stop to prevent stacking
on("onResourceStop", (resourceName) => {
    if (GetCurrentResourceName() !== resourceName) return
    if (heartbeatInterval) {
        clearInterval(heartbeatInterval)
        heartbeatInterval = null
    }
})
