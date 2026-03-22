"use server"

import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"

export async function dismissAnnouncement(announcementId: string) {
    const session = await auth()
    if (!session?.user?.id) throw new Error("Unauthorized")

    await prisma.announcementDismissal.upsert({
        where: {
            userId_announcementId: {
                userId: session.user.id,
                announcementId,
            },
        },
        update: {},
        create: {
            userId: session.user.id,
            announcementId,
        },
    })
}
