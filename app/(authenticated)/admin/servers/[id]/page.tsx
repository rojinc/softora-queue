import { prisma } from "@/lib/prisma"
import { notFound } from "next/navigation"
import { ServerDetailClient } from "./ServerDetailClient"

export default async function ServerDetailPage(props: { params: Promise<{ id: string }> }) {
    const { id } = await props.params

    const server = await prisma.server.findUnique({
        where: { id },
        include: {
            queues: {
                orderBy: { priority: "asc" }
            }
        }
    })

    if (!server) notFound()

    return (
        <div className="animate-in fade-in zoom-in-95 duration-500 ease-out">
            <ServerDetailClient server={server} queues={server.queues} />
        </div>
    )
}
