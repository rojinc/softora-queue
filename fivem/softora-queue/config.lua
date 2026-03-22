--[[
    Softora Queue - Configuration
    
    Set these values to match your Softora Queue web panel deployment.
    The API key is found in the admin panel under the server settings.
]]

Config = {}

-- The base URL of your Softora Queue web panel (no trailing slash)
-- Used for HTTP API calls and as fallback when WebSocket is unavailable.
-- Examples: "https://queue.yourserver.com", "http://localhost:3000"
Config.ApiUrl = "http://localhost:3000"

-- The WebSocket bridge URL (direct connection to the FiveM bridge service)
-- This bypasses the reverse proxy for reliable WebSocket connections.
-- Set to your Server A IP + bridge port, e.g. "http://123.45.67.89:3001"
-- Leave empty to use Config.ApiUrl for WebSocket (original behaviour)
Config.WsBridgeUrl = ""

-- The API key for this server (from admin panel → Servers → your server)
Config.ApiKey = "CHANGE_ME"

-- How often to send a heartbeat (in seconds)
-- The heartbeat syncs the player list with the web panel and catches ghost sessions.
-- Lower values = faster offline detection when the server crashes.
Config.HeartbeatInterval = 5

-- How long to wait for API responses (in milliseconds)
Config.HttpTimeout = 10000

-- The URL to show players when they're not in the queue
-- This is where they go to join the queue via their browser
Config.QueueUrl = "http://localhost:3000"

-- Deferral messages shown to connecting players.
-- Use %s where the queue URL should be inserted.
Config.Messages = {
    -- Shown while checking authorization
    Checking = "Checking your queue status...",

    -- Default: player hasn't joined the queue or hasn't accepted their slot yet
    NotInQueue = "You need to join the queue first.\nGo to %s to get in line.",

    -- Player was in queue but their join window expired
    JoinExpired = "Your slot has expired. Go back to %s and rejoin the queue.",

    -- Steam is required but FiveM has no Steam identifier
    NoSteam = "Steam is required to play on this server.\nMake sure FiveM is launched through Steam.",

    -- Discord is required but FiveM has no Discord identifier
    NoDiscord = "Discord is required to play on this server.\nMake sure Discord is linked in your FiveM settings.",

    -- Steam identity on FiveM doesn't match the portal account
    MismatchSteam = "The Steam account on your FiveM doesn't match your queue account.\nMake sure you're using the same Steam on both. Portal: %s",

    -- Discord identity on FiveM doesn't match the portal account
    MismatchDiscord = "The Discord account on your FiveM doesn't match your queue account.\nMake sure you're using the same Discord on both. Portal: %s",

    -- Server is offline / restarting / in maintenance
    ServerOffline = "Server is currently offline. Try again later.",
    ServerRestarting = "Server is restarting. Please wait a moment and try again.",
    ServerMaintenance = "Server is under maintenance. Only authorized staff can join right now.",

    -- Server is at capacity (all slots occupied)
    ServerFull = "The server is currently full. Please wait in the queue — you will be offered a slot when one opens up.\nQueue portal: %s",

    -- API unreachable or internal error
    ApiError = "Queue system is temporarily unavailable. Please try again in a moment.",
}

-- What to do when the API is unreachable during a connection attempt
-- "deny"  = Block the player with an error message (safer, recommended)
-- "allow" = Let the player through (less strict, avoids lockouts during outages)
Config.OnApiFailure = "deny"

-- Which identifiers to verify when a player connects.
-- This cross-checks the FiveM identifiers against the portal account.
-- Options:
--   "steam"   = Only verify Steam hex (default, simplest)
--   "discord" = Only verify Discord ID
--   "both"    = Require BOTH Steam AND Discord to match the portal account
Config.IdentityCheck = "both"

-- Enable debug prints to the server console
Config.Debug = false

-- ─── Bridge config values to convars so JS scripts can access them ──
-- FiveM runs Lua and JS in separate runtimes; Lua globals like `Config`
-- are invisible to V8.  SetConvar makes them available via GetConvar().
SetConvar("softora_api_url",            Config.ApiUrl)
SetConvar("softora_ws_bridge_url",      Config.WsBridgeUrl or "")
SetConvar("softora_api_key",            Config.ApiKey)
SetConvar("softora_queue_url",          Config.QueueUrl)
SetConvar("softora_heartbeat_interval", tostring(Config.HeartbeatInterval))
SetConvar("softora_http_timeout",       tostring(Config.HttpTimeout))
SetConvar("softora_on_api_failure",     Config.OnApiFailure)
SetConvar("softora_identity_check",     Config.IdentityCheck)
SetConvar("softora_debug",              Config.Debug and "true" or "false")

-- Flatten Messages table into individual convars
for key, value in pairs(Config.Messages) do
    SetConvar("softora_msg_" .. key, value)
end
