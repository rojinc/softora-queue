/**
 * Softora Queue — JS Config Bridge
 *
 * Reconstructs the Config object for the V8 runtime by reading convars
 * that config.lua wrote via SetConvar.  This lets heartbeat.js and main.js
 * reference `Config.xxx` exactly the same way the Lua scripts do.
 */

globalThis.Config = {
    ApiUrl: GetConvar("softora_api_url", ""),
    WsBridgeUrl: GetConvar("softora_ws_bridge_url", ""),
    ApiKey: GetConvar("softora_api_key", "CHANGE_ME"),
    QueueUrl: GetConvar("softora_queue_url", ""),
    HeartbeatInterval: parseInt(GetConvar("softora_heartbeat_interval", "5"), 10) || 5,
    HttpTimeout: parseInt(GetConvar("softora_http_timeout", "10000"), 10) || 10000,
    OnApiFailure: GetConvar("softora_on_api_failure", "deny"),
    IdentityCheck: GetConvar("softora_identity_check", "both"),
    Debug: GetConvar("softora_debug", "false") === "true",
    Messages: {
        Checking: GetConvar("softora_msg_Checking", "Checking your queue status..."),
        NotInQueue: GetConvar("softora_msg_NotInQueue", "You need to join the queue first.\nGo to %s to get in line."),
        JoinExpired: GetConvar("softora_msg_JoinExpired", "Your slot has expired. Go back to %s and rejoin the queue."),
        NoSteam: GetConvar("softora_msg_NoSteam", "Steam is required to play on this server.\nMake sure FiveM is launched through Steam."),
        NoDiscord: GetConvar("softora_msg_NoDiscord", "Discord is required to play on this server.\nMake sure Discord is linked in your FiveM settings."),
        MismatchSteam: GetConvar("softora_msg_MismatchSteam", "The Steam account on your FiveM doesn't match your queue account.\nMake sure you're using the same Steam on both. Portal: %s"),
        MismatchDiscord: GetConvar("softora_msg_MismatchDiscord", "The Discord account on your FiveM doesn't match your queue account.\nMake sure you're using the same Discord on both. Portal: %s"),
        ServerOffline: GetConvar("softora_msg_ServerOffline", "Server is currently offline. Try again later."),
        ServerRestarting: GetConvar("softora_msg_ServerRestarting", "Server is restarting. Please wait a moment and try again."),
        ServerMaintenance: GetConvar("softora_msg_ServerMaintenance", "Server is under maintenance. Only authorized staff can join right now."),
        ServerFull: GetConvar("softora_msg_ServerFull", "The server is currently full. Please wait in the queue — you will be offered a slot when one opens up.\nQueue portal: %s"),
        ApiError: GetConvar("softora_msg_ApiError", "Queue system is temporarily unavailable. Please try again in a moment."),
    },
}
