import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { fetchDiscordRoles } from "@/lib/discord"
import Link from "next/link"
import { LinkSteamPrompt } from "./LinkSteamPrompt"
import { ServerCards } from "./ServerCards"
import { AnnouncementBanners } from "./AnnouncementBanners"
import { BanBanner } from "./BanBanner"

export default async function DashboardPage(props: { searchParams: Promise<{ success?: string }> }) {
    const session = await auth()
    if (!session?.user?.id) return null

    // Fetch fresh user data from DB because the JWT session may have stale `steamHex` 
    // immediately after they return from the OAuth flow.
    const dbUser = await prisma.user.findUnique({
        where: { id: session.user.id },
        select: { steamHex: true }
    })

    // Also respect the success parameter from the OAuth callback
    const searchParams = await props.searchParams
    const justLinked = searchParams.success === 'steam_linked'
    const hasSteamHex = !!dbUser?.steamHex || justLinked

    // Fetch active announcements not dismissed by this user and not expired
    const [announcements, activeBan, openTickets] = await Promise.all([
        prisma.announcement.findMany({
            where: {
                active: true,
                OR: [
                    { expiresAt: null },
                    { expiresAt: { gt: new Date() } },
                ],
                NOT: {
                    dismissals: {
                        some: { userId: session.user.id },
                    },
                },
            },
            select: {
                id: true,
                title: true,
                message: true,
                type: true,
                createdAt: true,
            },
            orderBy: { createdAt: "desc" },
        }),
        prisma.ban.findFirst({
            where: {
                userId: session.user.id,
                active: true,
                OR: [
                    { expiresAt: null },
                    { expiresAt: { gt: new Date() } },
                ],
            },
            select: {
                id: true,
                reason: true,
                expiresAt: true,
                createdAt: true,
            },
            orderBy: { createdAt: "desc" },
        }),
        prisma.ticket.findMany({
            where: {
                createdById: session.user.id,
                status: { notIn: ["closed", "resolved"] },
            },
            select: {
                id: true,
                subject: true,
                status: true,
                updatedAt: true,
                supportType: { select: { name: true } },
                _count: { select: { messages: true } },
            },
            orderBy: { updatedAt: "desc" },
            take: 5,
        }),
    ])

    // Fetch all servers with queue tier info
    const servers = await prisma.server.findMany({
        select: {
            id: true,
            name: true,
            slots: true,
            status: true,
            allowlistEnabled: true,
            offerTimeoutSecs: true,
            joinTimeoutSecs: true,
            queues: {
                select: { name: true, priority: true, discordRoleId: true },
                orderBy: { priority: "asc" },
            },
            _count: { select: { queueEntries: true } },
        },
        orderBy: { createdAt: "asc" },
    })

    // Fetch user's Discord roles so we only expose tiers they qualify for
    const dashUser = await prisma.user.findUnique({
        where: { id: session.user.id },
        select: { discordId: true },
    })
    let userRoles: string[] = []
    if (dashUser?.discordId) {
        userRoles = await fetchDiscordRoles(dashUser.discordId)
    }
    const userRoleSet = new Set(userRoles)

    // Filter queues per server — only include tiers the user's Discord roles match
    const filteredServers = servers.map((s) => ({
        ...s,
        queues: s.queues
            .filter((q) => userRoleSet.has(q.discordRoleId))
            .map(({ name, priority }) => ({ name, priority })),
    }))

    return (
        <div className="w-full max-w-6xl animate-in fade-in zoom-in-95 duration-500 ease-out">
            <div className="mb-8 pl-2">
                <h1 className="text-3xl font-bold tracking-tight text-white mb-2">
                    Welcome back, {session.user?.name || "Admin"}
                </h1>
                <p className="text-chrome-400">
                    Welcome to our RP server! Hope you will have great time here.
                </p>
            </div>

            {!hasSteamHex && <LinkSteamPrompt />}

            {activeBan && (
                <BanBanner ban={JSON.parse(JSON.stringify(activeBan))} />
            )}

            {announcements.length > 0 && (
                <AnnouncementBanners announcements={JSON.parse(JSON.stringify(announcements))} />
            )}

            {openTickets.length > 0 && (
                <div className="mb-6">
                    <div className="mb-3 pl-2 flex items-center justify-between">
                        <div>
                            <h2 className="text-lg font-semibold text-white mb-0.5">Open Tickets</h2>
                            <p className="text-sm text-chrome-500">Your active support requests.</p>
                        </div>
                        <Link
                            href="/tickets"
                            className="text-xs text-brand-gold hover:text-brand-gold-light transition-colors"
                        >
                            View all
                        </Link>
                    </div>
                    <div className="flex flex-col gap-2">
                        {openTickets.map((ticket) => (
                            <Link
                                key={ticket.id}
                                href={`/tickets/${ticket.id}`}
                                className="bg-black/30 border border-white/5 rounded-lg p-4 hover:border-white/10 hover:bg-black/40 transition-all group block"
                            >
                                <div className="flex items-center justify-between gap-4">
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-2 mb-1">
                                            <span className={`inline-flex px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider border ${
                                                ticket.status === "in_progress" ? "bg-amber-500/10 text-amber-400 border-amber-500/30"
                                                : ticket.status === "awaiting_reply" ? "bg-purple-500/10 text-purple-400 border-purple-500/30"
                                                : "bg-blue-500/10 text-blue-400 border-blue-500/30"
                                            }`}>
                                                {ticket.status === "in_progress" ? "In Progress"
                                                : ticket.status === "awaiting_reply" ? "Awaiting Reply"
                                                : "Open"}
                                            </span>
                                            <span className="text-xs text-chrome-500">{ticket.supportType.name}</span>
                                        </div>
                                        <h3 className="text-sm font-medium text-white truncate group-hover:text-brand-gold-light transition-colors">
                                            {ticket.subject}
                                        </h3>
                                    </div>
                                    <span className="text-xs text-chrome-500 shrink-0">
                                        {ticket._count.messages} {ticket._count.messages === 1 ? "msg" : "msgs"}
                                    </span>
                                </div>
                            </Link>
                        ))}
                    </div>
                </div>
            )}

            <div className="mb-6 pl-2">
                <h2 className="text-lg font-semibold text-white mb-1">Servers</h2>
                <p className="text-sm text-chrome-500">Select a server to join the queue.</p>
            </div>

            <ServerCards servers={filteredServers} />
        </div>
    )
}
