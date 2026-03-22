import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { DISCORD_PLACEHOLDER_GUILD_ID } from "@/lib/discord"
import Image from "next/image"
import {
    MetallicCard,
    MetallicCardHeader,
    MetallicCardTitle,
    MetallicCardContent,
} from "@/components/MetallicCard"

export default async function ManageAccountPage() {
    const session = await auth()

    if (!session?.user?.id) return null

    // Fetch the full User and associated Discord Account from the database
    const dbUser = await prisma.user.findUnique({
        where: { id: session.user.id },
        include: { accounts: true },
    })

    if (!dbUser) return null

    const discordAccount = dbUser.accounts.find((acc) => acc.provider === "discord")

    // Format the join date
    const joinDate = new Intl.DateTimeFormat("en-US", {
        year: "numeric",
        month: "long",
        day: "numeric",
    }).format(dbUser.createdAt)

    // Fetch Roles from Discord API if environment variables are present
    let serverRoles: string[] = []
    const guildId = process.env.DISCORD_GUILD_ID
    const botToken = process.env.DISCORD_BOT_TOKEN
    const discordId = discordAccount?.providerAccountId

    if (guildId && botToken && discordId && guildId !== DISCORD_PLACEHOLDER_GUILD_ID) {
        try {
            // 1. Fetch guild roles to get exact role IDs and their names
            const guildRolesRes = await fetch(`https://discord.com/api/v10/guilds/${guildId}/roles`, {
                headers: {
                    Authorization: `Bot ${botToken}`,
                },
                next: { revalidate: 300 }, // Cache for 5 minutes
            } as RequestInit)

            // 2. Fetch the specific member to get what roles they have
            const memberRes = await fetch(`https://discord.com/api/v10/guilds/${guildId}/members/${discordId}`, {
                headers: {
                    Authorization: `Bot ${botToken}`,
                },
                next: { revalidate: 60 }, // Cache member for 1 minute
            } as RequestInit)

            if (guildRolesRes.ok && memberRes.ok) {
                const guildRolesData: { id: string; name: string }[] = await guildRolesRes.json()
                const memberData: { roles?: string[] } = await memberRes.json()

                // Map the member's role IDs to the actual role names
                const memberRoleIds = memberData.roles || []
                serverRoles = memberRoleIds.map((id: string) => {
                    const role = guildRolesData.find((r) => r.id === id)
                    return role ? role.name : null
                }).filter(Boolean) as string[]
            } else {
                console.error("Failed to fetch Discord data", await guildRolesRes.text(), await memberRes.text())
            }
        } catch (e) {
            console.error("Exception fetching Discord roles", e)
        }
    }

    return (
        <div className="w-full max-w-3xl animate-in fade-in slide-in-from-bottom-4 duration-500 ease-out">
            <div className="mb-8 pl-2">
                <h1 className="text-3xl font-bold tracking-tight text-white mb-2">
                    Account Management
                </h1>
                <p className="text-chrome-400">
                    View your profile details and Discord server access.
                </p>
            </div>

            <MetallicCard className="mb-6">
                <MetallicCardHeader>
                    <MetallicCardTitle className="text-xl">Profile Snapshot</MetallicCardTitle>
                </MetallicCardHeader>
                <MetallicCardContent>
                    <div className="flex flex-col sm:flex-row items-center sm:items-start gap-6">
                        {/* Massive metallic Avatar ring tinted Gold/Red */}
                        <div className="relative h-24 w-24 rounded-full p-1 bg-linear-to-br from-brand-gold/40 to-brand-red/40 shadow-[inset_0_1px_0_rgba(223,166,42,0.4)]">
                            <div className="absolute inset-0 rounded-full bg-chrome-950 -z-10" />
                            <div className="h-full w-full rounded-full overflow-hidden border border-brand-gold/20 bg-chrome-900">
                                {session.user.image ? (
                                    <Image
                                        src={session.user.image}
                                        alt="Avatar"
                                        width={96}
                                        height={96}
                                        className="h-full w-full object-cover"
                                    />
                                ) : (
                                    <div className="flex h-full w-full items-center justify-center text-brand-gold text-3xl font-light">
                                        {session.user.name?.charAt(0) || "?"}
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Basic Details */}
                        <div className="flex-1 space-y-4 w-full">
                            <div className="flex flex-col sm:flex-row justify-between border-b border-white/10 pb-4">
                                <div>
                                    <span className="text-chrome-500 text-sm uppercase tracking-wider block mb-1">
                                        Display Name
                                    </span>
                                    <span className="text-white text-lg font-medium">
                                        {session.user.name}
                                    </span>
                                </div>
                                <div className="mt-4 sm:mt-0">
                                    <span className="text-chrome-500 text-sm uppercase tracking-wider block mb-1">
                                        Discord ID
                                    </span>
                                    <span className="text-chrome-300 font-mono">
                                        {discordId || "Not found"}
                                    </span>
                                </div>
                            </div>

                            <div className="flex flex-col sm:flex-row justify-between pt-2">
                                <div>
                                    <span className="text-chrome-500 text-sm uppercase tracking-wider block mb-1">
                                        Email Address
                                    </span>
                                    <span className="text-chrome-300">
                                        {session.user.email}
                                    </span>
                                </div>
                                <div className="mt-4 sm:mt-0">
                                    <span className="text-chrome-500 text-sm uppercase tracking-wider block mb-1">
                                        Steam Hex
                                    </span>
                                    <span className="text-chrome-300 font-mono">
                                        {dbUser.steamHex || "Not Linked"}
                                    </span>
                                </div>
                            </div>

                            <div className="flex flex-col sm:flex-row justify-between pt-2 border-t border-white/5 mt-2">
                                <div>
                                    <span className="text-chrome-500 text-sm uppercase tracking-wider block mb-1">
                                        Member Since
                                    </span>
                                    <span className="text-chrome-300">
                                        {joinDate}
                                    </span>
                                </div>
                            </div>
                        </div>
                    </div>
                </MetallicCardContent>
            </MetallicCard>

            {/* Roles Section */}
            <MetallicCard>
                <MetallicCardHeader>
                    <MetallicCardTitle className="text-xl">Server Roles</MetallicCardTitle>
                </MetallicCardHeader>
                <MetallicCardContent>
                    {serverRoles.length > 0 ? (
                        <div className="flex gap-2 flex-wrap">
                            {serverRoles.map((role, idx) => (
                                <div
                                    key={idx}
                                    className="px-3 py-1.5 rounded-full bg-white/5 border border-white/10 text-sm text-chrome-200 shadow-sm"
                                >
                                    {role}
                                </div>
                            ))}
                        </div>
                    ) : !guildId || !botToken ? (
                        <div className="p-4 rounded-lg bg-yellow-500/10 border border-yellow-500/20 text-yellow-200/80 text-sm">
                            Bot token not configured. Please add DISCORD_GUILD_ID and DISCORD_BOT_TOKEN to environment variables.
                        </div>
                    ) : (
                        <div className="text-chrome-500 italic">
                            No roles found on the configured server.
                        </div>
                    )}
                </MetallicCardContent>
            </MetallicCard>

        </div>
    )
}
