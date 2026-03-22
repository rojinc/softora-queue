--[[
    Softora Queue - FiveM Resource
    Standalone queue gating system (no framework dependency)
    
    Connects to the Softora Queue web panel via WebSocket (Socket.IO).
    Falls back to HTTP when the WebSocket connection is unavailable.
    Manages player authorization through deferrals, session tracking,
    and periodic heartbeat reconciliation.
]]

fx_version "cerulean"
game "gta5"

name "softora-queue"
description "Softora Queue - Server queue gating system"
author "Softora"
version "1.0.0"

-- Shared config (loaded before server scripts)
shared_script "config.lua"

-- Server-side scripts
-- Lua HTTP helpers loaded first (used as fallback when WS is unavailable)
-- JS scripts handle all main logic via WebSocket with HTTP fallback
server_scripts {
    "server/http.lua",
    "server/config.js",
    "server/http.js",
    "server/ws.js",
    "server/main.js",
    "server/heartbeat.js",
}
