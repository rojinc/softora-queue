export const DISCORD_PLACEHOLDER_GUILD_ID = "YOUR_DISCORD_SERVER_ID_HERE"

/**
 * Fetch a Discord guild member's roles using the bot token.
 * Tries the Discord.js bot cache first (instant, no API call) and falls back
 * to a REST API call. Returns an empty array if the lookup fails or is not configured.
 */
export async function fetchDiscordRoles(discordId: string): Promise<string[]> {
    const guildId = process.env.DISCORD_GUILD_ID
    const botToken = process.env.DISCORD_BOT_TOKEN

    if (!guildId || !botToken || guildId === DISCORD_PLACEHOLDER_GUILD_ID) {
        return []
    }

    // Try bot cache first (instant, no API call)
    if (globalThis.__discordClient?.isReady()) {
        try {
            const guild = globalThis.__discordClient.guilds.cache.get(guildId)
            const member = guild?.members.cache.get(discordId) || await guild?.members.fetch(discordId)
            if (member) return [...member.roles.cache.keys()]
        } catch {
            // Fall through to REST API
        }
    }

    try {
        const res = await fetch(
            `https://discord.com/api/v10/guilds/${guildId}/members/${discordId}`,
            { headers: { Authorization: `Bot ${botToken}` }, cache: "no-store" }
        )
        if (res.ok) {
            const data = await res.json()
            return data.roles || []
        }
    } catch {
        // Silently continue
    }

    return []
}
