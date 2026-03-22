import type { Client } from "discord.js"

declare global {
    // Discord.js Gateway client — set by the Discord Gateway bot in server.mjs.
    // Used by fetchDiscordRoles() in lib/discord.ts to serve role lookups from cache.
    var __discordClient: Client | undefined

    // Role sync debounce cache — module-level Map exposed via globalThis so
    // the Discord Gateway bot (server.mjs) can invalidate entries on role change.
    var __roleSyncCache: Map<string, number> | undefined
}
