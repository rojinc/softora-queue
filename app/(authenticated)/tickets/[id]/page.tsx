import { auth } from "@/auth"
import { redirect } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { TicketDetailClient } from "./TicketDetailClient"

export default async function TicketDetailPage({
    params,
}: {
    params: Promise<{ id: string }>
}) {
    const session = await auth()
    if (!session?.user?.id) redirect("/")

    const { id } = await params

    const ticket = await prisma.ticket.findUnique({
        where: { id },
        include: {
            supportType: { select: { name: true } },
            createdBy: { select: { id: true, name: true, image: true } },
            assignedTo: { select: { id: true, name: true, image: true } },
            closedBy: { select: { name: true } },
            messages: {
                include: {
                    author: { select: { id: true, name: true, image: true, isAdmin: true } },
                },
                orderBy: { createdAt: "asc" },
            },
        },
    })

    if (!ticket) redirect("/tickets")
    if (ticket.createdById !== session.user.id && !session.user.isAdmin) redirect("/tickets")

    return (
        <div className="w-full max-w-4xl mx-auto flex flex-col gap-6 animate-in fade-in duration-300">
            <TicketDetailClient
                ticket={JSON.parse(JSON.stringify(ticket))}
                currentUserId={session.user.id}
                isAdmin={session.user.isAdmin ?? false}
            />
        </div>
    )
}
