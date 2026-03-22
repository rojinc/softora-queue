"use server"

import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { revalidatePath } from "next/cache"
import { clearServerQueue, invalidateTimingCache } from "@/lib/queue"
import { createAuditLog } from "@/lib/audit"

async function requireAdmin() {
    const session = await auth()
    if (!session?.user?.id || !session.user.isAdmin) {
        throw new Error("Unauthorized")
    }
    return session
}

// ─── Server CRUD ───

export async function createServer(name: string, slots: number) {
    const session = await requireAdmin()

    if (!name.trim()) throw new Error("Server name is required.")
    if (slots < 1 || slots > 1024) throw new Error("Slots must be between 1 and 1024.")

    const server = await prisma.server.create({
        data: {
            name: name.trim(),
            slots,
        }
    })

    await createAuditLog({
        actorId: session.user.id,
        action: "server.create",
        targetId: server.id,
        targetType: "server",
        description: `Created server "${name.trim()}" with ${slots} slots`,
        metadata: { serverId: server.id, name: name.trim(), slots },
    })

    revalidatePath('/admin/servers')
    return server
}

export async function updateServer(
    serverId: string,
    name: string,
    slots: number,
    allowlistEnabled?: boolean,
    allowlistRoleId?: string,
    offerTimeoutSecs?: number,
    joinTimeoutSecs?: number,
    rejoinWindowSecs?: number,
    maintenanceMode?: boolean,
    devRoleId?: string | null
) {
    const session = await requireAdmin()

    if (!name.trim()) throw new Error("Server name is required.")
    if (slots < 1 || slots > 1024) throw new Error("Slots must be between 1 and 1024.")

    if (allowlistEnabled && (!allowlistRoleId?.trim() || !/^\d+$/.test(allowlistRoleId.trim()))) {
        throw new Error("A valid Discord Role ID is required for allowlist (numeric only).")
    }

    // Only maintenance mode can be toggled from the dashboard.
    // Online/offline/restarting are controlled by the FiveM server via API.
    if (maintenanceMode !== undefined && devRoleId && !/^\d+$/.test(devRoleId.trim())) {
        throw new Error("A valid Discord Role ID is required for dev role (numeric only).")
    }

    // Validate timing settings
    if (offerTimeoutSecs !== undefined && (offerTimeoutSecs < 10 || offerTimeoutSecs > 600)) {
        throw new Error("Offer timeout must be between 10 and 600 seconds.")
    }
    if (joinTimeoutSecs !== undefined && (joinTimeoutSecs < 60 || joinTimeoutSecs > 3600)) {
        throw new Error("Join timeout must be between 60 and 3600 seconds.")
    }
    if (rejoinWindowSecs !== undefined && (rejoinWindowSecs < 0 || rejoinWindowSecs > 3600)) {
        throw new Error("Rejoin window must be between 0 and 3600 seconds.")
    }

    // Validate reserved slots still fit when reducing server slots
    if (slots) {
        const existingQueues = await prisma.queue.findMany({
            where: { serverId },
            select: { reservedSlots: true }
        })
        const totalReserved = existingQueues.reduce((sum: number, q: { reservedSlots: number }) => sum + q.reservedSlots, 0)
        if (totalReserved > slots) {
            throw new Error(`Cannot reduce slots to ${slots}. There are ${totalReserved} reserved slots allocated across priority tiers. Reduce reserved slot allocations first.`)
        }
    }

    // Determine if maintenance mode is being toggled.
    // Only maintenance can be set from the dashboard — online/offline is controlled by the FiveM server.
    let newStatus: string | undefined
    let shouldClearQueue = false

    if (maintenanceMode !== undefined) {
        const current = await prisma.server.findUnique({
            where: { id: serverId },
            select: { status: true },
        })

        if (maintenanceMode && current?.status !== "maintenance") {
            // Entering maintenance — clear the queue
            newStatus = "maintenance"
            shouldClearQueue = true
        } else if (!maintenanceMode && current?.status === "maintenance") {
            // Leaving maintenance — go back to offline (FiveM heartbeat will bring it online)
            newStatus = "offline"
        }
    }

    await prisma.server.update({
        where: { id: serverId },
        data: {
            name: name.trim(),
            slots,
            ...(allowlistEnabled !== undefined
                ? {
                    allowlistEnabled,
                    allowlistRoleId: allowlistEnabled ? allowlistRoleId?.trim() || null : null,
                }
                : {}),
            ...(offerTimeoutSecs !== undefined ? { offerTimeoutSecs } : {}),
            ...(joinTimeoutSecs !== undefined ? { joinTimeoutSecs } : {}),
            ...(rejoinWindowSecs !== undefined ? { rejoinWindowSecs } : {}),
            ...(newStatus !== undefined ? { status: newStatus } : {}),
            ...(devRoleId !== undefined ? { devRoleId: devRoleId?.trim() || null } : {}),
        }
    })

    // Clear the entire queue when entering maintenance mode.
    // This removes ALL queue entries (waiting, offered, accepted), steam lookups,
    // active player sessions, and the simulation flag — a full wipe.
    if (shouldClearQueue) {
        await clearServerQueue(serverId, false)
    }

    // Invalidate cached timing config so new values take effect immediately
    invalidateTimingCache(serverId)

    revalidatePath('/admin/servers')
    revalidatePath(`/admin/servers/${serverId}`)

    await createAuditLog({
        actorId: session.user.id,
        action: shouldClearQueue ? "server.maintenance_on" : newStatus === "offline" ? "server.maintenance_off" : "server.update",
        targetId: serverId,
        targetType: "server",
        description: `Updated server "${name.trim()}"${shouldClearQueue ? " - maintenance mode enabled, queue cleared" : newStatus === "offline" ? " - maintenance mode disabled" : ""}`,
        metadata: { serverId, name: name.trim(), slots, status: newStatus, allowlistEnabled, shouldClearQueue, maintenanceMode },
    })
}

export async function deleteServer(serverId: string) {
    const session = await requireAdmin()

    const server = await prisma.server.findUnique({ where: { id: serverId }, select: { name: true } })
    if (!server) throw new Error("Server not found")

    // Clear all Redis queue data before deleting the server from the database
    // isRestart=false: no need to record a restart timestamp since the server is being permanently removed
    await clearServerQueue(serverId, false)

    await prisma.server.delete({ where: { id: serverId } })

    await createAuditLog({
        actorId: session.user.id,
        action: "server.delete",
        targetId: serverId,
        targetType: "server",
        description: `Deleted server "${server.name}"`,
        metadata: { serverId, serverName: server.name },
    })

    revalidatePath('/admin/servers')
}

export async function regenerateApiKey(serverId: string) {
    const session = await requireAdmin()

    const server = await prisma.server.findUnique({ where: { id: serverId }, select: { name: true } })
    if (!server) throw new Error("Server not found")

    const newKey = `sv_${crypto.randomUUID().replace(/-/g, '')}`

    await prisma.server.update({
        where: { id: serverId },
        data: { apiKey: newKey }
    })

    await createAuditLog({
        actorId: session.user.id,
        action: "server.regenerate_key",
        targetId: serverId,
        targetType: "server",
        description: `Regenerated API key for server "${server.name}"`,
        metadata: { serverId },
    })

    revalidatePath(`/admin/servers/${serverId}`)
    return newKey
}

// ─── Queue CRUD ───

export async function createQueue(serverId: string, name: string, priority: number, discordRoleId: string, reservedSlots: number = 0) {
    const session = await requireAdmin()

    if (!name.trim()) throw new Error("Queue name is required.")
    if (priority < 0 || priority > 999) throw new Error("Priority must be between 0 and 999.")
    if (!discordRoleId.trim() || !/^\d+$/.test(discordRoleId.trim())) {
        throw new Error("A valid Discord Role ID is required (numeric only).")
    }
    if (!Number.isInteger(reservedSlots) || reservedSlots < 0) {
        throw new Error("Reserved slots must be a non-negative integer.")
    }

    // Check for duplicate Discord Role ID on this server
    const existing = await prisma.queue.findFirst({
        where: { serverId, discordRoleId: discordRoleId.trim() }
    })
    if (existing) {
        throw new Error("This Discord Role ID is already used by another priority power on this server.")
    }

    // Validate reserved slots against server capacity
    if (reservedSlots > 0) {
        const server = await prisma.server.findUnique({
            where: { id: serverId },
            select: { slots: true }
        })
        if (!server) throw new Error("Server not found.")

        const existingQueues = await prisma.queue.findMany({
            where: { serverId },
            select: { reservedSlots: true }
        })
        const totalAllocated = existingQueues.reduce((sum: number, q: { reservedSlots: number }) => sum + q.reservedSlots, 0)

        if (totalAllocated + reservedSlots > server.slots) {
            throw new Error(`Cannot allocate ${reservedSlots} reserved slots. Only ${server.slots - totalAllocated} slots available to allocate (${totalAllocated} already allocated out of ${server.slots} total).`)
        }
    }

    await prisma.queue.create({
        data: {
            name: name.trim(),
            priority,
            discordRoleId: discordRoleId.trim(),
            reservedSlots,
            serverId,
        }
    })

    await createAuditLog({
        actorId: session.user.id,
        action: "queue.create",
        targetId: serverId,
        targetType: "queue",
        description: `Created priority tier "${name.trim()}" (priority ${priority}) on server`,
        metadata: { serverId, name: name.trim(), priority, discordRoleId: discordRoleId.trim(), reservedSlots },
    })

    revalidatePath(`/admin/servers/${serverId}`)
}

export async function deleteQueue(queueId: string) {
    const session = await requireAdmin()

    const queue = await prisma.queue.findUnique({ where: { id: queueId } })
    if (!queue) throw new Error("Queue not found.")

    await prisma.queue.delete({ where: { id: queueId } })

    await createAuditLog({
        actorId: session.user.id,
        action: "queue.delete",
        targetId: queue.serverId,
        targetType: "queue",
        description: `Deleted priority tier "${queue.name}" from server`,
        metadata: { queueId, serverId: queue.serverId, queueName: queue.name },
    })

    revalidatePath(`/admin/servers/${queue.serverId}`)
}

export async function updateQueueReservedSlots(queueId: string, reservedSlots: number) {
    const session = await requireAdmin()

    if (!Number.isInteger(reservedSlots) || reservedSlots < 0) {
        throw new Error("Reserved slots must be a non-negative integer.")
    }

    const queue = await prisma.queue.findUnique({ where: { id: queueId } })
    if (!queue) throw new Error("Queue not found.")

    const server = await prisma.server.findUnique({
        where: { id: queue.serverId },
        select: { slots: true }
    })
    if (!server) throw new Error("Server not found.")

    const otherQueues = await prisma.queue.findMany({
        where: { serverId: queue.serverId, id: { not: queueId } },
        select: { reservedSlots: true }
    })
    const otherAllocated = otherQueues.reduce((sum: number, q: { reservedSlots: number }) => sum + q.reservedSlots, 0)

    if (otherAllocated + reservedSlots > server.slots) {
        throw new Error(`Cannot allocate ${reservedSlots} reserved slots. Only ${server.slots - otherAllocated} slots available to allocate (${otherAllocated} already allocated out of ${server.slots} total).`)
    }

    await prisma.queue.update({
        where: { id: queueId },
        data: { reservedSlots }
    })

    await createAuditLog({
        actorId: session.user.id,
        action: "queue.update_slots",
        targetId: queue.serverId,
        targetType: "queue",
        description: `Updated reserved slots for "${queue.name}" to ${reservedSlots}`,
        metadata: { queueId, serverId: queue.serverId, queueName: queue.name, previousSlots: queue.reservedSlots, newSlots: reservedSlots },
    })

    revalidatePath(`/admin/servers/${queue.serverId}`)
}

export async function reorderQueues(serverId: string, orderedQueueIds: string[]) {
    const session = await requireAdmin()

    // Assign new priorities based on the list order (index = priority)
    await prisma.$transaction(
        orderedQueueIds.map((id, index) =>
            prisma.queue.update({
                where: { id },
                data: { priority: index }
            })
        )
    )

    await createAuditLog({
        actorId: session.user.id,
        action: "queue.reorder",
        targetId: serverId,
        targetType: "queue",
        description: `Reordered priority tiers on server`,
        metadata: { serverId, newOrder: orderedQueueIds },
    })

    revalidatePath(`/admin/servers/${serverId}`)
}
