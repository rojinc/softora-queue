/**
 * Softora Queue
 *
 * Hooks into FiveM player lifecycle events and communicates with the
 * Softora Queue web panel via WebSocket (Socket.IO).
 *
 * Events:
 * • playerConnecting  → check-player (deferrals gate via WS ack)
 * • playerJoining     → player-event: connected
 * • playerDropped     → player-event: disconnected
 * • onResourceStart   → status: started
 * • onResourceStop    → status: stopping
 *
 * Falls back to HTTP when the WebSocket connection is unavailable.
 */

// HTTP helpers from http.lua are available as SoftoraHTTP global

/**
 * Extract the steam hex identifier from a player's identifiers.
 * @param {number} source - Player server ID
 * @returns {string|null} Steam hex (without "steam:" prefix), lowercased
 */
function getSteamHex(source) {
    const numIdentifiers = GetNumPlayerIdentifiers(source)
    for (let i = 0; i < numIdentifiers; i++) {
        const id = GetPlayerIdentifier(source, i)
        if (id && id.startsWith("steam:")) {
            return id.slice(6).toLowerCase()
        }
    }
    return null
}

/**
 * Extract the Discord ID from a player's identifiers.
 * @param {number} source - Player server ID
 * @returns {string|null} Discord ID (without "discord:" prefix)
 */
function getDiscordId(source) {
    const numIdentifiers = GetNumPlayerIdentifiers(source)
    for (let i = 0; i < numIdentifiers; i++) {
        const id = GetPlayerIdentifier(source, i)
        if (id && id.startsWith("discord:")) {
            return id.slice(8)
        }
    }
    return null
}

/**
 * Get a player's name safely.
 * @param {number} source - Player server ID
 * @returns {string} Player name
 */
function getSafeName(source) {
    return GetPlayerName(source) || `Player ${source}`
}

// ─── Player Connecting (Deferrals Gate) ──────────────────────────────

on("playerConnecting", async (name, setKickReason, deferrals) => {
    const source = globalThis.source
    deferrals.defer()

    // Small yield to let deferrals initialize
    await new Promise((resolve) => setTimeout(resolve, 0))

    deferrals.update(Config.Messages.Checking)

    const checkMode = Config.IdentityCheck || "steam"
    const needsSteam = checkMode === "steam" || checkMode === "both"
    const needsDiscord = checkMode === "discord" || checkMode === "both"

    const steamHex = getSteamHex(source)
    const discordId = getDiscordId(source)

    if (needsSteam && !steamHex) {
        deferrals.done(Config.Messages.NoSteam)
        return
    }

    if (needsDiscord && !discordId) {
        deferrals.done(Config.Messages.NoDiscord)
        return
    }

    try {
        let data = null

        // Try WebSocket first (instant response via ack)
        if (SoftoraWS.isConnected()) {
            try {
                data = await SoftoraWS.emitWithAck("fivem:check-player", {
                    steamHex: steamHex || undefined,
                    discordId: discordId || undefined,
                }, Config.HttpTimeout || 10000)
            } catch (wsErr) {
                if (Config.Debug) {
                    console.log(`[softora-queue] WS check-player failed, falling back to HTTP: ${wsErr.message}`)
                }
                data = null
            }
        }

        // Fallback to HTTP if WS unavailable or failed
        if (!data) {
            data = await checkPlayerHTTP(steamHex, discordId)
        }

        if (!data) {
            // API unreachable
            if (Config.OnApiFailure === "allow") {
                deferrals.done()
            } else {
                deferrals.done(Config.Messages.ApiError)
            }
            return
        }

        // Check authorization
        if (data.allowed === true) {
            if (Config.Debug) {
                console.log(`[softora-queue] Allowed: ${name} (steam:${steamHex})`)
            }
            deferrals.done()
            return
        }

        const reason = data.reason || "not_in_queue"

        if (Config.Debug) {
            console.log(`[softora-queue] Denied: ${name} (steam:${steamHex}) reason: ${reason}`)
        }

        // Map reason codes to player-facing messages
        const reasonMessages = {
            not_in_queue: Config.Messages.NotInQueue,
            not_accepted: Config.Messages.NotInQueue,
            join_expired: Config.Messages.JoinExpired,
            mismatch_steam: Config.Messages.MismatchSteam,
            mismatch_discord: Config.Messages.MismatchDiscord,
            server_offline: Config.Messages.ServerOffline,
            server_restarting: Config.Messages.ServerRestarting,
            server_maintenance: Config.Messages.ServerMaintenance,
            server_full: Config.Messages.ServerFull,
        }

        const message = reasonMessages[reason] || Config.Messages.NotInQueue
        // Insert queue URL where %s appears
        deferrals.done(message.replace(/%s/g, Config.QueueUrl))
    } catch (err) {
        console.log(`[softora-queue] Check-player error for ${name}: ${err.message}`)
        if (Config.OnApiFailure === "allow") {
            deferrals.done()
        } else {
            deferrals.done(Config.Messages.ApiError)
        }
    }
})

/**
 * HTTP fallback for check-player (when WS is unavailable).
 * @returns {Promise<object|null>} Parsed response or null on failure
 */
function checkPlayerHTTP(steamHex, discordId) {
    return new Promise((resolve) => {
        let url = SoftoraHTTP.Url("/api/server/check-player")
            + "?apiKey=" + SoftoraHTTP.UrlEncode(Config.ApiKey)

        if (steamHex) url += "&steamHex=" + SoftoraHTTP.UrlEncode(steamHex)
        if (discordId) url += "&discordId=" + SoftoraHTTP.UrlEncode(discordId)

        const timeout = setTimeout(() => resolve(null), Config.HttpTimeout || 10000)

        SoftoraHTTP.Get(url, (statusCode, body) => {
            clearTimeout(timeout)
            if (!statusCode || statusCode === 0 || statusCode >= 500) {
                resolve(null)
                return
            }
            try {
                const data = SoftoraHTTP.ParseJSON(body)
                resolve(data || null)
            } catch {
                resolve(null)
            }
        })
    })
}

// ─── Player Joined (Session Start) ──────────────────────────────────

on("playerJoining", () => {
    const source = globalThis.source
    const steamHex = getSteamHex(source)
    const name = getSafeName(source)

    if (!steamHex) {
        if (Config.Debug) {
            console.log(`[softora-queue] playerJoining: no steam identifier for ${name}`)
        }
        return
    }

    // Try WebSocket first
    const sent = SoftoraWS.emit("fivem:player-event", {
        steamHex,
        event: "connected",
    })

    if (sent) {
        if (Config.Debug) {
            console.log(`[softora-queue] Reported connection via WS: ${name} (steam:${steamHex})`)
        }
        return
    }

    // Fallback to HTTP
    const url = SoftoraHTTP.Url("/api/server/player-event")
    SoftoraHTTP.Post(url, {
        apiKey: Config.ApiKey,
        steamHex,
        event: "connected",
    }, (statusCode) => {
        if (statusCode && statusCode >= 200 && statusCode < 300) {
            if (Config.Debug) {
                console.log(`[softora-queue] Reported connection via HTTP: ${name} (steam:${steamHex})`)
            }
        } else {
            console.log(`[softora-queue] Failed to report connection for ${name}: HTTP ${statusCode}`)
        }
    })
})

// ─── Player Dropped (Session End) ───────────────────────────────────

on("playerDropped", (reason) => {
    const source = globalThis.source
    const steamHex = getSteamHex(source)
    const name = getSafeName(source)

    if (!steamHex) {
        if (Config.Debug) {
            console.log(`[softora-queue] playerDropped: no steam identifier for ${name}`)
        }
        return
    }

    if (Config.Debug) {
        console.log(`[softora-queue] Player dropped: ${name} (steam:${steamHex}) — ${reason}`)
    }

    // Try WebSocket first
    const sent = SoftoraWS.emit("fivem:player-event", {
        steamHex,
        event: "disconnected",
    })

    if (sent) {
        if (Config.Debug) {
            console.log(`[softora-queue] Reported disconnect via WS: ${name} (steam:${steamHex})`)
        }
        return
    }

    // Fallback to HTTP
    const url = SoftoraHTTP.Url("/api/server/player-event")
    SoftoraHTTP.Post(url, {
        apiKey: Config.ApiKey,
        steamHex,
        event: "disconnected",
    }, (statusCode) => {
        if (statusCode && statusCode >= 200 && statusCode < 300) {
            if (Config.Debug) {
                console.log(`[softora-queue] Reported disconnect via HTTP: ${name} (steam:${steamHex})`)
            }
        } else {
            console.log(`[softora-queue] Failed to report disconnect for ${name}: HTTP ${statusCode}`)
        }
    })
})

// ─── Resource Start ─────────────────────────────────────────────────

on("onResourceStart", async (resourceName) => {
    if (GetCurrentResourceName() !== resourceName) return

    console.log("╔══════════════════════════════════════════╗")
    console.log("║       Softora Queue v1.0.0 loaded        ║")
    console.log("╠══════════════════════════════════════════╣")
    console.log(`║  API:  ${Config.ApiUrl}`)
    console.log(`║  Mode: WebSocket + HTTP fallback`)
    console.log(`║  Check: ${Config.IdentityCheck}`)
    console.log(`║  Debug: ${Config.Debug}`)
    console.log("╚══════════════════════════════════════════╝")

    if (Config.ApiKey === "CHANGE_ME") {
        console.log("^1[softora-queue] WARNING: API key is not configured! Edit config.lua^0")
        return
    }

    // Initialize WebSocket connection
    SoftoraWS.connect()

    // Wait for WS to connect (up to 5s), then report started
    let wsReady = false
    for (let i = 0; i < 10; i++) {
        await new Promise((resolve) => setTimeout(resolve, 500))
        if (SoftoraWS.isConnected()) {
            wsReady = true
            break
        }
    }

    if (wsReady) {
        // Report via WebSocket
        SoftoraWS.emit("fivem:status", { event: "started" })
        console.log("[softora-queue] Server status reported via WS: online")
    } else {
        // Fallback: report via HTTP with retries (same as v1)
        console.log("[softora-queue] WS not connected, falling back to HTTP for status report")
        const url = SoftoraHTTP.Url("/api/server/status")

        for (let attempt = 1; attempt <= 5; attempt++) {
            const result = await new Promise((resolve) => {
                SoftoraHTTP.Post(url, {
                    apiKey: Config.ApiKey,
                    event: "started",
                }, (statusCode) => {
                    resolve(statusCode && statusCode >= 200 && statusCode < 300)
                })
            })

            if (result) {
                console.log("[softora-queue] Server status reported via HTTP: online")
                break
            }

            console.log(`[softora-queue] HTTP status report attempt ${attempt}/5 failed`)
            if (attempt < 5) {
                await new Promise((resolve) => setTimeout(resolve, 3000))
            }
        }
    }
})

// ─── Resource Stop ──────────────────────────────────────────────────

on("onResourceStop", (resourceName) => {
    if (GetCurrentResourceName() !== resourceName) return
    if (Config.ApiKey === "CHANGE_ME") return

    console.log("[softora-queue] Server stopping — notifying queue system...")

    // Try WebSocket first (instant)
    if (SoftoraWS.isConnected()) {
        SoftoraWS.emit("fivem:status", { event: "stopping" })
        console.log("[softora-queue] Server status reported via WS: stopping")
        SoftoraWS.disconnect()
        return
    }

    // Fallback: synchronous HTTP
    const url = SoftoraHTTP.Url("/api/server/status")
    const statusCode = SoftoraHTTP.PostSync(url, {
        apiKey: Config.ApiKey,
        event: "stopping",
    })

    if (statusCode && statusCode >= 200 && statusCode < 300) {
        console.log("[softora-queue] Server status reported via HTTP: stopping")
    } else {
        console.log(`[softora-queue] Failed to report server stop: HTTP ${statusCode}`)
    }
})
