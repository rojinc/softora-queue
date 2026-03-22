import { prisma } from "@/lib/prisma"
import { AdminTicketsClient } from "./AdminTicketsClient"

const PAGE_SIZE = 20

export default async function AdminTicketsPage() {
    const [stats, ticketsData, supportTypes, admins] = await Promise.all([
        getStats(),
        getTicketsData(1, PAGE_SIZE, "all"),
        prisma.supportType.findMany({
            orderBy: { sortOrder: "asc" },
            include: { _count: { select: { tickets: true } } },
        }),
        prisma.user.findMany({
            where: { OR: [{ isAdmin: true }, { isModerator: true }] },
            select: { id: true, name: true, image: true },
        }),
    ])

    return (
        <div className="flex flex-col gap-6 w-full animate-in fade-in duration-300">
            <div className="pl-2">
                <h1 className="text-3xl font-bold tracking-tight text-white mb-2">Tickets</h1>
                <p className="text-chrome-400">Manage support tickets and categories.</p>
            </div>
            <AdminTicketsClient
                initialTickets={JSON.parse(JSON.stringify(ticketsData.tickets))}
                initialTotal={ticketsData.total}
                stats={stats}
                supportTypes={JSON.parse(JSON.stringify(supportTypes))}
                admins={JSON.parse(JSON.stringify(admins))}
                pageSize={PAGE_SIZE}
            />
        </div>
    )
}

async function getStats() {
    const [total, open, inProgress, awaitingReply, resolved, closed] = await Promise.all([
        prisma.ticket.count(),
        prisma.ticket.count({ where: { status: "open" } }),
        prisma.ticket.count({ where: { status: "in_progress" } }),
        prisma.ticket.count({ where: { status: "awaiting_reply" } }),
        prisma.ticket.count({ where: { status: "resolved" } }),
        prisma.ticket.count({ where: { status: "closed" } }),
    ])
    return { total, open, inProgress, awaitingReply, resolved, closed }
}

async function getTicketsData(page: number, pageSize: number, filter: string) {
    const where = filter && filter !== "all"
        ? filter === "needs_response"
            ? { status: { in: ["open", "in_progress"] } }
            : { status: filter }
        : {}

    const [tickets, total] = await Promise.all([
        prisma.ticket.findMany({
            where,
            include: {
                supportType: { select: { name: true } },
                createdBy: { select: { id: true, name: true, image: true } },
                assignedTo: { select: { name: true, image: true } },
                _count: { select: { messages: true } },
            },
            orderBy: [
                { status: "asc" },
                { updatedAt: "desc" },
            ],
            skip: (page - 1) * pageSize,
            take: pageSize,
        }),
        prisma.ticket.count({ where }),
    ])

    return { tickets, total }
}
