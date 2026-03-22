"use server"

import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { revalidatePath } from "next/cache"
import { createAuditLog } from "@/lib/audit"

async function requireAdmin() {
    const session = await auth()
    if (!session?.user?.isAdmin) throw new Error("Unauthorized")
    return session
}

async function requireStaff() {
    const session = await auth()
    if (!session?.user?.isAdmin && !session?.user?.isModerator) throw new Error("Unauthorized")
    return session
}

export async function getAnnouncements() {
    await requireStaff()

    return prisma.announcement.findMany({
        include: {
            createdBy: { select: { name: true, image: true } },
            _count: { select: { dismissals: true } },
        },
        orderBy: { createdAt: "desc" },
    })
}

export async function createAnnouncement(data: {
    title: string
    message: string
    type: string
    expiresAt?: string | null
}) {
    const session = await requireStaff()

    if (!data.title.trim() || !data.message.trim()) {
        throw new Error("Title and message are required")
    }

    const validTypes = ["info", "warning", "maintenance", "update", "critical"]
    if (!validTypes.includes(data.type)) {
        throw new Error("Invalid announcement type")
    }

    await prisma.announcement.create({
        data: {
            title: data.title.trim(),
            message: data.message.trim(),
            type: data.type,
            expiresAt: data.expiresAt ? new Date(data.expiresAt) : null,
            createdById: session.user.id,
        },
    })

    await createAuditLog({
        actorId: session.user.id,
        action: "announcement.create",
        targetType: "announcement",
        description: `Created ${data.type} announcement: "${data.title.trim()}"`,
        metadata: { title: data.title.trim(), type: data.type, expiresAt: data.expiresAt },
    })

    revalidatePath("/admin/announcements")
    revalidatePath("/dashboard")
}

export async function deleteAnnouncement(id: string) {
    const session = await requireStaff()

    const ann = await prisma.announcement.findUnique({ where: { id }, select: { title: true } })
    if (!ann) throw new Error("Announcement not found")

    await prisma.announcement.delete({ where: { id } })

    await createAuditLog({
        actorId: session.user.id,
        action: "announcement.delete",
        targetId: id,
        targetType: "announcement",
        description: `Deleted announcement: "${ann?.title || id}"`,
        metadata: { announcementId: id, title: ann?.title },
    })

    revalidatePath("/admin/announcements")
    revalidatePath("/dashboard")
}

export async function toggleAnnouncementActive(id: string, active: boolean) {
    const session = await requireStaff()

    const ann = await prisma.announcement.findUnique({ where: { id }, select: { title: true } })
    if (!ann) throw new Error("Announcement not found")

    await prisma.announcement.update({
        where: { id },
        data: { active },
    })

    await createAuditLog({
        actorId: session.user.id,
        action: "announcement.toggle",
        targetId: id,
        targetType: "announcement",
        description: `${active ? "Activated" : "Deactivated"} announcement: "${ann?.title || id}"`,
        metadata: { announcementId: id, title: ann?.title, active },
    })

    revalidatePath("/admin/announcements")
    revalidatePath("/dashboard")
}

export async function updateAnnouncement(
    id: string,
    data: {
        title: string
        message: string
        type: string
        expiresAt?: string | null
    }
) {
    const session = await requireStaff()

    if (!data.title.trim() || !data.message.trim()) {
        throw new Error("Title and message are required")
    }

    const validTypes = ["info", "warning", "maintenance", "update", "critical"]
    if (!validTypes.includes(data.type)) {
        throw new Error("Invalid announcement type")
    }

    const existing = await prisma.announcement.findUnique({ where: { id }, select: { id: true } })
    if (!existing) throw new Error("Announcement not found")

    await prisma.announcement.update({
        where: { id },
        data: {
            title: data.title.trim(),
            message: data.message.trim(),
            type: data.type,
            expiresAt: data.expiresAt ? new Date(data.expiresAt) : null,
        },
    })

    await createAuditLog({
        actorId: session.user.id,
        action: "announcement.update",
        targetId: id,
        targetType: "announcement",
        description: `Updated announcement: "${data.title.trim()}"`,
        metadata: { announcementId: id, title: data.title.trim(), type: data.type },
    })

    revalidatePath("/admin/announcements")
    revalidatePath("/dashboard")
}
