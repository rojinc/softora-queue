"use server"

import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { revalidatePath } from "next/cache"
import { createAuditLog } from "@/lib/audit"

async function requireAuth() {
    const session = await auth()
    if (!session?.user?.id) throw new Error("Unauthorized")
    return session
}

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

function isStaff(session: { user: { isAdmin?: boolean; isModerator?: boolean } }) {
    return !!(session.user.isAdmin || session.user.isModerator)
}

// ─── Support Types ───────────────────────────────────────

export async function getActiveSupportTypes() {
    return prisma.supportType.findMany({
        where: { active: true },
        orderBy: { sortOrder: "asc" },
    })
}

export async function getAllSupportTypes() {
    await requireStaff()
    return prisma.supportType.findMany({
        orderBy: { sortOrder: "asc" },
        include: { _count: { select: { tickets: true } } },
    })
}

export async function createSupportType(data: { name: string; description?: string }) {
    const session = await requireAdmin()
    if (!data.name.trim()) throw new Error("Name is required")

    const existing = await prisma.supportType.findUnique({ where: { name: data.name.trim() } })
    if (existing) throw new Error("A support type with that name already exists")

    const maxOrder = await prisma.supportType.aggregate({ _max: { sortOrder: true } })

    const supportType = await prisma.supportType.create({
        data: {
            name: data.name.trim(),
            description: data.description?.trim() || null,
            sortOrder: (maxOrder._max.sortOrder ?? -1) + 1,
        },
    })

    await createAuditLog({
        actorId: session.user.id,
        action: "support_type.create",
        targetId: supportType.id,
        targetType: "support_type",
        description: `Created support type: "${data.name.trim()}"`,
        metadata: { name: data.name.trim() },
    })

    revalidatePath("/admin/tickets")
    revalidatePath("/tickets")
}

export async function updateSupportType(id: string, data: { name?: string; description?: string; active?: boolean; sortOrder?: number }) {
    const session = await requireAdmin()

    const existing = await prisma.supportType.findUnique({ where: { id } })
    if (!existing) throw new Error("Support type not found")

    if (data.name) {
        const dup = await prisma.supportType.findFirst({ where: { name: data.name.trim(), id: { not: id } } })
        if (dup) throw new Error("A support type with that name already exists")
    }

    await prisma.supportType.update({
        where: { id },
        data: {
            ...(data.name !== undefined && { name: data.name.trim() }),
            ...(data.description !== undefined && { description: data.description.trim() || null }),
            ...(data.active !== undefined && { active: data.active }),
            ...(data.sortOrder !== undefined && { sortOrder: data.sortOrder }),
        },
    })

    await createAuditLog({
        actorId: session.user.id,
        action: "support_type.update",
        targetId: id,
        targetType: "support_type",
        description: `Updated support type: "${existing.name}"`,
        metadata: { changes: data },
    })

    revalidatePath("/admin/tickets")
    revalidatePath("/tickets")
}

export async function deleteSupportType(id: string) {
    const session = await requireAdmin()

    const existing = await prisma.supportType.findUnique({
        where: { id },
        include: { _count: { select: { tickets: true } } },
    })
    if (!existing) throw new Error("Support type not found")
    if (existing._count.tickets > 0) throw new Error("Cannot delete a support type that has tickets. Deactivate it instead.")

    await prisma.supportType.delete({ where: { id } })

    await createAuditLog({
        actorId: session.user.id,
        action: "support_type.delete",
        targetId: id,
        targetType: "support_type",
        description: `Deleted support type: "${existing.name}"`,
        metadata: { name: existing.name },
    })

    revalidatePath("/admin/tickets")
    revalidatePath("/tickets")
}

// ─── HTML Sanitization (server-side) ──────────────────────

const ALLOWED_TAGS = new Set([
    "b", "strong", "i", "em", "u", "s", "strike", "del",
    "ul", "ol", "li", "br", "p", "div", "span", "pre", "code",
    "h1", "h2", "h3", "h4", "h5", "h6", "blockquote",
])

function sanitizeHtml(html: string): string {
    return html
        .replace(/<\/?([a-zA-Z][a-zA-Z0-9]*)\b[^>]*>/gi, (match, tag) => {
            const tagLower = tag.toLowerCase()
            if (!ALLOWED_TAGS.has(tagLower)) return ""
            if (match.startsWith("</")) return `</${tagLower}>`
            return `<${tagLower}>`
        })
        .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
        .replace(/on\w+\s*=\s*["'][^"']*["']/gi, "")
        .replace(/javascript\s*:/gi, "")
}

function stripHtmlTags(html: string): string {
    return html.replace(/<[^>]*>/g, "").trim()
}

// ─── Tickets ─────────────────────────────────────────────

export async function createTicket(data: {
    subject: string
    supportTypeId: string
    priority: string
    message: string
    targetUserId?: string // admin creating ticket for a user
}) {
    const session = await requireAuth()

    if (!data.subject.trim()) throw new Error("Subject is required")
    if (!stripHtmlTags(data.message)) throw new Error("Message is required")

    const supportType = await prisma.supportType.findUnique({ where: { id: data.supportTypeId } })
    if (!supportType || !supportType.active) throw new Error("Invalid support type")

    const validPriorities = ["low", "normal", "high", "urgent"]
    if (!validPriorities.includes(data.priority)) throw new Error("Invalid priority")

    // If staff is creating for a user
    const creatorId = data.targetUserId && isStaff(session) ? data.targetUserId : session.user.id

    // Verify target user exists if specified
    if (data.targetUserId && isStaff(session)) {
        const targetUser = await prisma.user.findUnique({ where: { id: data.targetUserId } })
        if (!targetUser) throw new Error("Target user not found")
    }

    const sanitizedMessage = sanitizeHtml(data.message)

    const ticket = await prisma.ticket.create({
        data: {
            subject: data.subject.trim(),
            supportTypeId: data.supportTypeId,
            priority: data.priority,
            createdById: creatorId,
            messages: {
                create: {
                    content: sanitizedMessage,
                    authorId: session.user.id,
                    isAdmin: isStaff(session),
                },
            },
        },
    })

    await createAuditLog({
        actorId: session.user.id,
        action: "ticket.create",
        targetId: ticket.id,
        targetType: "ticket",
        description: `Created ticket: "${data.subject.trim()}"${data.targetUserId ? ` for user ${data.targetUserId}` : ""}`,
        metadata: { subject: data.subject.trim(), supportTypeId: data.supportTypeId, priority: data.priority },
    })

    revalidatePath("/tickets")
    revalidatePath("/admin/tickets")

    return ticket.id
}

export async function getMyTickets() {
    const session = await requireAuth()

    return prisma.ticket.findMany({
        where: {
            createdById: session.user.id,
            status: { notIn: ["closed", "resolved"] },
        },
        include: {
            supportType: { select: { name: true } },
            assignedTo: { select: { name: true, image: true } },
            _count: { select: { messages: true } },
        },
        orderBy: { updatedAt: "desc" },
    })
}

export async function getTicketDetail(ticketId: string) {
    const session = await requireAuth()

    const ticket = await prisma.ticket.findUnique({
        where: { id: ticketId },
        include: {
            supportType: { select: { name: true } },
            createdBy: { select: { id: true, name: true, image: true } },
            assignedTo: { select: { id: true, name: true, image: true } },
            closedBy: { select: { name: true } },
            messages: {
                include: {
                    author: { select: { id: true, name: true, image: true, isAdmin: true } },
                },
                orderBy: { createdAt: "asc" },
            },
        },
    })

    if (!ticket) throw new Error("Ticket not found")

    // Users can only see their own tickets, staff can see all
    if (ticket.createdById !== session.user.id && !isStaff(session)) {
        throw new Error("Unauthorized")
    }

    return ticket
}

export async function replyToTicket(ticketId: string, content: string) {
    const session = await requireAuth()

    if (!stripHtmlTags(content)) throw new Error("Message is required")

    const ticket = await prisma.ticket.findUnique({
        where: { id: ticketId },
        select: { createdById: true, status: true, subject: true },
    })

    if (!ticket) throw new Error("Ticket not found")
    if (ticket.createdById !== session.user.id && !isStaff(session)) {
        throw new Error("Unauthorized")
    }
    if (ticket.status === "closed") throw new Error("Cannot reply to a closed ticket")

    const staffReply = isStaff(session)
    const sanitizedContent = sanitizeHtml(content)

    await prisma.$transaction([
        prisma.ticketMessage.create({
            data: {
                ticketId,
                content: sanitizedContent,
                authorId: session.user.id,
                isAdmin: staffReply,
            },
        }),
        prisma.ticket.update({
            where: { id: ticketId },
            data: {
                status: staffReply ? "awaiting_reply" : "in_progress",
                updatedAt: new Date(),
            },
        }),
    ])

    await createAuditLog({
        actorId: session.user.id,
        action: "ticket.reply",
        targetId: ticketId,
        targetType: "ticket",
        description: `Replied to ticket: "${ticket.subject}"`,
        metadata: { ticketId, isAdmin: staffReply },
    })

    revalidatePath(`/tickets/${ticketId}`)
    revalidatePath(`/admin/tickets/${ticketId}`)
    revalidatePath("/admin/tickets")
}

export async function updateTicketStatus(ticketId: string, status: string) {
    const session = await requireStaff()

    const validStatuses = ["open", "awaiting_reply", "in_progress", "resolved", "closed"]
    if (!validStatuses.includes(status)) throw new Error("Invalid status")

    const ticket = await prisma.ticket.findUnique({
        where: { id: ticketId },
        select: { subject: true, status: true },
    })
    if (!ticket) throw new Error("Ticket not found")

    await prisma.ticket.update({
        where: { id: ticketId },
        data: {
            status,
            ...(status === "closed" && { closedAt: new Date(), closedById: session.user.id }),
            ...(status !== "closed" && { closedAt: null, closedById: null }),
        },
    })

    await createAuditLog({
        actorId: session.user.id,
        action: "ticket.update_status",
        targetId: ticketId,
        targetType: "ticket",
        description: `Changed ticket status from "${ticket.status}" to "${status}": "${ticket.subject}"`,
        metadata: { ticketId, oldStatus: ticket.status, newStatus: status },
    })

    revalidatePath(`/tickets/${ticketId}`)
    revalidatePath(`/admin/tickets/${ticketId}`)
    revalidatePath("/admin/tickets")
}

export async function closeTicket(ticketId: string) {
    const session = await requireAuth()

    const ticket = await prisma.ticket.findUnique({
        where: { id: ticketId },
        select: { createdById: true, subject: true },
    })
    if (!ticket) throw new Error("Ticket not found")

    // Users can close their own, staff can close any
    if (ticket.createdById !== session.user.id && !isStaff(session)) {
        throw new Error("Unauthorized")
    }

    await prisma.ticket.update({
        where: { id: ticketId },
        data: {
            status: "closed",
            closedAt: new Date(),
            closedById: session.user.id,
        },
    })

    await createAuditLog({
        actorId: session.user.id,
        action: "ticket.close",
        targetId: ticketId,
        targetType: "ticket",
        description: `Closed ticket: "${ticket.subject}"`,
        metadata: { ticketId },
    })

    revalidatePath(`/tickets/${ticketId}`)
    revalidatePath(`/admin/tickets/${ticketId}`)
    revalidatePath("/admin/tickets")
}

export async function reopenTicket(ticketId: string) {
    const session = await requireAuth()

    const ticket = await prisma.ticket.findUnique({
        where: { id: ticketId },
        select: { createdById: true, status: true, subject: true },
    })
    if (!ticket) throw new Error("Ticket not found")
    if (ticket.status !== "closed" && ticket.status !== "resolved") throw new Error("Ticket is not closed")
    if (ticket.createdById !== session.user.id && !isStaff(session)) {
        throw new Error("Unauthorized")
    }

    await prisma.ticket.update({
        where: { id: ticketId },
        data: {
            status: "open",
            closedAt: null,
            closedById: null,
        },
    })

    await createAuditLog({
        actorId: session.user.id,
        action: "ticket.reopen",
        targetId: ticketId,
        targetType: "ticket",
        description: `Reopened ticket: "${ticket.subject}"`,
        metadata: { ticketId },
    })

    revalidatePath(`/tickets/${ticketId}`)
    revalidatePath(`/admin/tickets/${ticketId}`)
    revalidatePath("/admin/tickets")
}

export async function assignTicket(ticketId: string, assignedToId: string | null) {
    const session = await requireStaff()

    const ticket = await prisma.ticket.findUnique({
        where: { id: ticketId },
        select: { subject: true },
    })
    if (!ticket) throw new Error("Ticket not found")

    if (assignedToId) {
        const user = await prisma.user.findUnique({ where: { id: assignedToId }, select: { isAdmin: true, isModerator: true } })
        if (!user) throw new Error("User not found")
        if (!user.isAdmin && !user.isModerator) throw new Error("Can only assign tickets to staff members")
    }

    await prisma.ticket.update({
        where: { id: ticketId },
        data: { assignedToId },
    })

    await createAuditLog({
        actorId: session.user.id,
        action: "ticket.assign",
        targetId: ticketId,
        targetType: "ticket",
        description: `${assignedToId ? "Assigned" : "Unassigned"} ticket: "${ticket.subject}"`,
        metadata: { ticketId, assignedToId },
    })

    revalidatePath(`/admin/tickets/${ticketId}`)
    revalidatePath("/admin/tickets")
}

// ─── Admin Ticket Queries ─────────────────────────────────

export async function getAllTickets(page: number = 1, pageSize: number = 20, filter?: string) {
    await requireStaff()

    const where = filter && filter !== "all"
        ? filter === "needs_response"
            ? { status: { in: ["open", "in_progress"] } }
            : { status: filter }
        : {}

    const [tickets, total] = await Promise.all([
        prisma.ticket.findMany({
            where,
            include: {
                supportType: { select: { name: true } },
                createdBy: { select: { id: true, name: true, image: true } },
                assignedTo: { select: { name: true, image: true } },
                _count: { select: { messages: true } },
            },
            orderBy: [
                { status: "asc" },
                { updatedAt: "desc" },
            ],
            skip: (page - 1) * pageSize,
            take: pageSize,
        }),
        prisma.ticket.count({ where }),
    ])

    return { tickets, total }
}

export async function getTicketStats() {
    await requireStaff()

    const [total, open, inProgress, awaitingReply, resolved, closed] = await Promise.all([
        prisma.ticket.count(),
        prisma.ticket.count({ where: { status: "open" } }),
        prisma.ticket.count({ where: { status: "in_progress" } }),
        prisma.ticket.count({ where: { status: "awaiting_reply" } }),
        prisma.ticket.count({ where: { status: "resolved" } }),
        prisma.ticket.count({ where: { status: "closed" } }),
    ])

    return { total, open, inProgress, awaitingReply, resolved, closed }
}

export async function getAdminList() {
    await requireStaff()
    return prisma.user.findMany({
        where: { OR: [{ isAdmin: true }, { isModerator: true }] },
        select: { id: true, name: true, image: true },
    })
}

export async function searchUsers(query: string) {
    await requireStaff()
    if (!query.trim()) return []

    return prisma.user.findMany({
        where: {
            OR: [
                { name: { contains: query.trim() } },
                { email: { contains: query.trim() } },
                { discordId: { contains: query.trim() } },
            ],
        },
        select: { id: true, name: true, image: true },
        take: 10,
    })
}
