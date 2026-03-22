import { auth } from "@/auth"
import { redirect } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { AdminTicketDetailClient } from "./AdminTicketDetailClient"

export default async function AdminTicketDetailPage({
    params,
}: {
    params: Promise<{ id: string }>
}) {
    const session = await auth()
    if (!session?.user?.isAdmin && !session?.user?.isModerator) redirect("/admin")

    const { id } = await params

    const [ticket, admins] = await Promise.all([
        prisma.ticket.findUnique({
            where: { id },
            include: {
                supportType: { select: { name: true } },
                createdBy: { select: { id: true, name: true, image: true, discordId: true } },
                assignedTo: { select: { id: true, name: true, image: true } },
                closedBy: { select: { name: true } },
                messages: {
                    include: {
                        author: { select: { id: true, name: true, image: true, isAdmin: true } },
                    },
                    orderBy: { createdAt: "asc" },
                },
            },
        }),
        prisma.user.findMany({
            where: { OR: [{ isAdmin: true }, { isModerator: true }] },
            select: { id: true, name: true, image: true },
        }),
    ])

    if (!ticket) redirect("/admin/tickets")

    return (
        <div className="flex flex-col gap-6 w-full animate-in fade-in duration-300">
            <AdminTicketDetailClient
                ticket={JSON.parse(JSON.stringify(ticket))}
                admins={JSON.parse(JSON.stringify(admins))}
                currentUserId={session.user.id}
            />
        </div>
    )
}
