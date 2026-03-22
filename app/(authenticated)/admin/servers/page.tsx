import { prisma } from "@/lib/prisma"
import { ServersListClient } from "./ServersListClient"

export default async function ServersPage() {
    const servers = await prisma.server.findMany({
        select: {
            id: true,
            name: true,
            slots: true,
            status: true,
            createdAt: true,
            _count: { select: { queues: true } },
        },
        orderBy: { createdAt: "desc" }
    })

    return (
        <div className="animate-in fade-in zoom-in-95 duration-500 ease-out">
            <div className="flex items-center justify-between mb-8">
                <div>
                    <h1 className="text-3xl font-bold tracking-tight text-white mb-2">
                        Servers
                    </h1>
                    <p className="text-chrome-400">
                        Manage your FiveM servers and their queue configurations.
                    </p>
                </div>
            </div>

            <ServersListClient servers={servers} />
        </div>
    )
}
