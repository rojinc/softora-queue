import { auth } from "@/auth"
import { redirect } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { TicketsListClient } from "./TicketsListClient"

export default async function TicketsPage() {
    const session = await auth()
    if (!session?.user?.id) redirect("/")

    const [tickets, supportTypes] = await Promise.all([
        prisma.ticket.findMany({
            where: {
                createdById: session.user.id,
            },
            include: {
                supportType: { select: { name: true } },
                assignedTo: { select: { name: true, image: true } },
                _count: { select: { messages: true } },
            },
            orderBy: { updatedAt: "desc" },
        }),
        prisma.supportType.findMany({
            where: { active: true },
            orderBy: { sortOrder: "asc" },
        }),
    ])

    return (
        <div className="w-full max-w-5xl mx-auto flex flex-col gap-6 animate-in fade-in duration-300">
            <div>
                <h1 className="text-3xl font-bold tracking-tight text-white mb-2">Support Tickets</h1>
                <p className="text-chrome-400">Create and track your support requests.</p>
            </div>
            <TicketsListClient
                tickets={JSON.parse(JSON.stringify(tickets))}
                supportTypes={JSON.parse(JSON.stringify(supportTypes))}
            />
        </div>
    )
}
