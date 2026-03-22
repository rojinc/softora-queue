import { prisma } from "@/lib/prisma"
import { AnnouncementsClient } from "./AnnouncementsClient"

export default async function AnnouncementsPage() {
    const announcements = await prisma.announcement.findMany({
        include: {
            createdBy: { select: { name: true, image: true } },
            _count: { select: { dismissals: true } },
        },
        orderBy: { createdAt: "desc" },
    })

    return (
        <div className="flex flex-col gap-8 w-full animate-in fade-in duration-300">
            <div className="pl-2">
                <h1 className="text-3xl font-bold tracking-tight text-white mb-2">Announcements</h1>
                <p className="text-chrome-400">Create and manage notices visible to all users on their dashboard.</p>
            </div>
            <AnnouncementsClient announcements={JSON.parse(JSON.stringify(announcements))} />
        </div>
    )
}
