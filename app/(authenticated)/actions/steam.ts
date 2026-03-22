"use server"

import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { revalidatePath } from "next/cache"
import { createAuditLog } from "@/lib/audit"

export async function linkSteamHex(hex: string) {
    const session = await auth()

    if (!session?.user?.id) {
        throw new Error("Unauthorized")
    }

    // Clean up input
    const cleanHex = hex.trim().toLowerCase()
    if (!cleanHex.startsWith("1100001") || cleanHex.length !== 15) {
        throw new Error("Invalid Steam Hex format. It should look like '1100001xxxxxxx'.")
    }

    try {
        const user = await prisma.user.findUnique({
            where: { id: session.user.id }
        })

        if (!user) throw new Error("User not found")
        if (user.steamHex) throw new Error("A Steam account is already linked to this profile.")

        await prisma.user.update({
            where: { id: user.id },
            data: { steamHex: cleanHex }
        })

        revalidatePath('/dashboard')
        revalidatePath('/manage-account')
        return { success: true }
    } catch (e) {
        if (e instanceof Error) {
            if ('code' in e && (e as { code: string }).code === 'P2002') {
                throw new Error("This Steam Hex is already linked to another account on this server.")
            }
            throw new Error(e.message)
        }
        throw new Error("Failed to link Steam Account.")
    }
}

export async function unlinkSteamHex(targetUserId: string) {
    const session = await auth()

    if (!session?.user?.id || !session.user.isAdmin) {
        throw new Error("Unauthorized or not an admin")
    }

    const user = await prisma.user.findUnique({ where: { id: targetUserId }, select: { name: true, steamHex: true } })
    if (!user) throw new Error("User not found")
    if (!user.steamHex) throw new Error("No Steam account is linked to this user")

    try {
        await prisma.user.update({
            where: { id: targetUserId },
            data: { steamHex: null }
        })

        await createAuditLog({
            actorId: session.user.id,
            action: "user.unlink_steam",
            targetId: targetUserId,
            targetType: "user",
            description: `Unlinked Steam account from ${user.name || targetUserId}`,
            metadata: { previousSteamHex: user.steamHex },
        })

        revalidatePath(`/admin/users/${targetUserId}`)
        revalidatePath('/admin/users')
        return { success: true }
    } catch {
        throw new Error("Failed to unlink Steam Account.")
    }
}
