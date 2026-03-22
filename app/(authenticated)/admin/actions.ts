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

export async function getUsers(page: number, pageSize: number, search: string) {
    await requireStaff()

    // Clamp inputs to safe positive integers
    const safePage = Math.max(1, Math.floor(page) || 1)
    const safePageSize = Math.min(100, Math.max(1, Math.floor(pageSize) || 15))

    const trimmed = search.trim()
    const where = trimmed
        ? {
            OR: [
                { name: { contains: trimmed } },
                { email: { contains: trimmed } },
                { discordId: { contains: trimmed } },
                { steamHex: { contains: trimmed } },
            ],
        }
        : {}

    const [users, total] = await Promise.all([
        prisma.user.findMany({
            where,
            orderBy: { createdAt: "desc" },
            skip: (safePage - 1) * safePageSize,
            take: safePageSize,
        }),
        prisma.user.count({ where }),
    ])

    return { users, total }
}

export async function toggleAdmin(userId: string, currentAdminStatus: boolean) {
    const session = await auth()
    if (!session?.user?.isAdmin) throw new Error("Unauthorized")

    // Don't allow users to remove their own admin access
    if (session.user.id === userId) {
        throw new Error("Cannot modify your own admin status")
    }

    const user = await prisma.user.findUnique({ where: { id: userId }, select: { name: true } })
    if (!user) throw new Error("User not found")

    await prisma.user.update({
        where: { id: userId },
        data: { isAdmin: !currentAdminStatus }
    })

    await createAuditLog({
        actorId: session.user.id,
        action: "user.toggle_admin",
        targetId: userId,
        targetType: "user",
        description: `${!currentAdminStatus ? "Granted" : "Revoked"} admin privileges for ${user.name || userId}`,
        metadata: { previousStatus: currentAdminStatus, newStatus: !currentAdminStatus },
    })

    revalidatePath("/admin/users")
    return { success: true }
}

export async function deleteUser(userId: string) {
    const session = await auth()
    if (!session?.user?.isAdmin) throw new Error("Unauthorized")

    if (session.user.id === userId) {
        throw new Error("Cannot delete your own account")
    }

    const user = await prisma.user.findUnique({ where: { id: userId }, select: { name: true, email: true, discordId: true, steamHex: true } })
    if (!user) throw new Error("User not found")

    await prisma.user.delete({
        where: { id: userId }
    })

    await createAuditLog({
        actorId: session.user.id,
        action: "user.delete",
        targetId: userId,
        targetType: "user",
        description: `Deleted user account: ${user.name || userId}`,
        metadata: { deletedUser: { name: user.name, email: user.email, discordId: user.discordId, steamHex: user.steamHex } },
    })

    revalidatePath("/admin/users")
    return { success: true }
}
