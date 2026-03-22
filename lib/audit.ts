import { prisma } from "@/lib/prisma"
import { headers } from "next/headers"

export type AuditCategory =
    | "moderation"
    | "user_management"
    | "server_management"
    | "content"
    | "system"

export type AuditAction =
    // Moderation
    | "ban.issue"
    | "ban.lift"
    | "flag.resolve"
    | "flag.created"
    // User management
    | "user.toggle_admin"
    | "user.delete"
    | "user.unlink_steam"
    | "user.login"
    | "user.steam_link"
    | "user.steam_link_blocked"
    | "user.connection_log"
    // Server management
    | "server.create"
    | "server.update"
    | "server.delete"
    | "server.regenerate_key"
    | "server.status_change"
    | "server.restarting"
    | "server.started"
    | "server.stopped"
    | "server.maintenance_on"
    | "server.maintenance_off"
    // Queue management (admin)
    | "queue.create"
    | "queue.delete"
    | "queue.update_slots"
    | "queue.reorder"
    // Queue activity (user)
    | "queue.join"
    | "queue.leave"
    | "queue.accept"
    | "queue.join_blocked"
    | "queue.accept_blocked"
    // Queue admin actions
    | "queue.move_position"
    | "queue.move_exact"
    | "queue.clear"
    | "queue.inject_test"
    | "queue.simulation_mode"
    // Player events (server-reported)
    | "player.connected"
    | "player.disconnected"
    // Content
    | "announcement.create"
    | "announcement.update"
    | "announcement.delete"
    | "announcement.toggle"
    // Tickets
    | "ticket.create"
    | "ticket.reply"
    | "ticket.close"
    | "ticket.reopen"
    | "ticket.assign"
    | "ticket.update_status"
    // Support Types
    | "support_type.create"
    | "support_type.update"
    | "support_type.delete"

const actionCategoryMap: Record<string, AuditCategory> = {
    "ban.issue": "moderation",
    "ban.lift": "moderation",
    "flag.resolve": "moderation",
    "flag.created": "moderation",
    "user.toggle_admin": "user_management",
    "user.delete": "user_management",
    "user.unlink_steam": "user_management",
    "user.login": "user_management",
    "user.steam_link": "user_management",
    "user.steam_link_blocked": "user_management",
    "user.connection_log": "system",
    "server.create": "server_management",
    "server.update": "server_management",
    "server.delete": "server_management",
    "server.regenerate_key": "server_management",
    "server.status_change": "server_management",
    "server.restarting": "server_management",
    "server.started": "server_management",
    "server.stopped": "server_management",
    "server.maintenance_on": "server_management",
    "server.maintenance_off": "server_management",
    "queue.create": "server_management",
    "queue.delete": "server_management",
    "queue.update_slots": "server_management",
    "queue.reorder": "server_management",
    "queue.join": "system",
    "queue.leave": "system",
    "queue.accept": "system",
    "queue.join_blocked": "moderation",
    "queue.accept_blocked": "moderation",
    "queue.move_position": "server_management",
    "queue.move_exact": "server_management",
    "queue.clear": "server_management",
    "queue.inject_test": "server_management",
    "queue.simulation_mode": "server_management",
    "player.connected": "system",
    "player.disconnected": "system",
    "announcement.create": "content",
    "announcement.update": "content",
    "announcement.delete": "content",
    "announcement.toggle": "content",
    "ticket.create": "content",
    "ticket.reply": "content",
    "ticket.close": "content",
    "ticket.reopen": "content",
    "ticket.assign": "content",
    "ticket.update_status": "content",
    "support_type.create": "content",
    "support_type.update": "content",
    "support_type.delete": "content",
}

interface AuditLogParams {
    actorId: string | null
    action: AuditAction
    description: string
    targetId?: string
    targetType?: string
    metadata?: Record<string, unknown>
}

export async function createAuditLog(params: AuditLogParams) {
    const { actorId, action, description, targetId, targetType, metadata } = params

    let ipAddress: string | null = null
    let userAgent: string | null = null

    try {
        const hdrs = await headers()
        ipAddress = hdrs.get("x-forwarded-for")?.split(",")[0]?.trim()
            ?? hdrs.get("x-real-ip")
            ?? null
        userAgent = hdrs.get("user-agent") ?? null
    } catch {
        // headers() may throw outside of request context
    }

    try {
        await prisma.auditLog.create({
            data: {
                actorId,
                action,
                category: actionCategoryMap[action] ?? "system",
                description,
                targetId: targetId ?? null,
                targetType: targetType ?? null,
                metadata: metadata ? JSON.stringify(metadata) : null,
                ipAddress,
                userAgent,
            },
        })
    } catch (err) {
        // Never let audit logging break the actual operation
        console.error("[audit] Failed to write audit log:", err)
    }
}
