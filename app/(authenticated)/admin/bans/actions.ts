"use server"

import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { revalidatePath } from "next/cache"
import { createAuditLog } from "@/lib/audit"

const MAX_BAN_REASON_LENGTH = 1000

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

export async function issueBan(
    userId: string,
    reason: string | null,
    durationMinutes: number | null // null = permanent
) {
    const session = await requireStaff()

    // Check user exists
    const user = await prisma.user.findUnique({ where: { id: userId } })
    if (!user) throw new Error("User not found")

    // Don't allow banning yourself
    if (session.user.id === userId) throw new Error("Cannot ban yourself")

    // Don't allow banning admins
    if (user.isAdmin) throw new Error("Cannot ban an administrator")

    // Moderators cannot ban other moderators — only admins can
    if (user.isModerator && !session.user.isAdmin) throw new Error("Only administrators can ban other moderators")

    // Normalize reason: trim whitespace and treat empty strings as null
    const normalizedReason = reason?.trim() || null

    // Validate ban reason length
    if (normalizedReason && normalizedReason.length > MAX_BAN_REASON_LENGTH) throw new Error(`Ban reason must be ${MAX_BAN_REASON_LENGTH} characters or fewer`)

    // Validate duration
    if (durationMinutes !== null && (durationMinutes <= 0 || !Number.isFinite(durationMinutes))) {
        throw new Error("Duration must be a positive number of minutes")
    }

    // Calculate expiry
    const expiresAt = durationMinutes
        ? new Date(Date.now() + durationMinutes * 60 * 1000)
        : null

    // Deactivate any existing active bans first
    await prisma.ban.updateMany({
        where: { userId, active: true },
        data: { active: false, liftedAt: new Date(), liftedById: session.user.id },
    })

    const ban = await prisma.ban.create({
        data: {
            userId,
            reason: normalizedReason,
            expiresAt,
            issuedById: session.user.id,
        },
    })

    // Also remove user from any active queues
    await prisma.queueEntry.deleteMany({ where: { userId } })

    // Flag any other accounts sharing IPs or fingerprints with this banned user
    await flagLinkedAccounts(userId)

    revalidatePath(`/admin/users/${userId}`)
    revalidatePath("/admin/bans")

    await createAuditLog({
        actorId: session.user.id,
        action: "ban.issue",
        targetId: userId,
        targetType: "user",
        description: `Banned ${user.name || userId}${durationMinutes ? ` for ${durationMinutes} minutes` : " permanently"}${normalizedReason ? `: ${normalizedReason}` : ""}`,
        metadata: { banId: ban.id, reason: normalizedReason, durationMinutes, expiresAt: expiresAt?.toISOString() ?? null, permanent: !durationMinutes },
    })

    return ban
}

export async function liftBan(banId: string) {
    const session = await requireStaff()

    const ban = await prisma.ban.findUnique({ where: { id: banId }, include: { user: { select: { name: true } } } })
    if (!ban) throw new Error("Ban not found")
    if (!ban.active) throw new Error("Ban is already lifted")

    await prisma.ban.update({
        where: { id: banId },
        data: {
            active: false,
            liftedAt: new Date(),
            liftedById: session.user.id,
        },
    })

    await createAuditLog({
        actorId: session.user.id,
        action: "ban.lift",
        targetId: ban?.userId,
        targetType: "user",
        description: `Lifted ban for ${ban?.user?.name || ban?.userId || banId}`,
        metadata: { banId, originalReason: ban?.reason },
    })

    revalidatePath("/admin/bans")
    revalidatePath("/admin/users")
    return { success: true }
}

export async function getBans(page: number, pageSize: number, filter: "active" | "expired" | "all") {
    await requireStaff()

    const safePage = Math.max(1, Math.floor(page) || 1)
    const safePageSize = Math.min(100, Math.max(1, Math.floor(pageSize) || 15))

    const where = filter === "active"
        ? { active: true, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] }
        : filter === "expired"
            ? { OR: [{ active: false }, { expiresAt: { lte: new Date() } }] }
            : {}

    const [bans, total] = await Promise.all([
        prisma.ban.findMany({
            where,
            include: {
                user: { select: { id: true, name: true, image: true, discordId: true, steamHex: true } },
                issuedBy: { select: { name: true } },
            },
            orderBy: { createdAt: "desc" },
            skip: (safePage - 1) * safePageSize,
            take: safePageSize,
        }),
        prisma.ban.count({ where }),
    ])

    return { bans, total }
}

export async function getUserBans(userId: string) {
    await requireStaff()
    return prisma.ban.findMany({
        where: { userId },
        include: { issuedBy: { select: { name: true } } },
        orderBy: { createdAt: "desc" },
    })
}

// ─── Anti-Spoofing: Flag linked accounts ────────────────

async function flagLinkedAccounts(bannedUserId: string) {
    // Get all connection logs for the banned user
    const bannedLogs = await prisma.connectionLog.findMany({
        where: { userId: bannedUserId },
        select: { ipAddress: true, fingerprint: true },
    })

    if (bannedLogs.length === 0) return

    const ips = [...new Set(bannedLogs.map((l) => l.ipAddress))]
    const fingerprints = [...new Set(bannedLogs.map((l) => l.fingerprint).filter(Boolean))] as string[]

    // Find other users who share IPs or fingerprints
    const linkedLogs = await prisma.connectionLog.findMany({
        where: {
            userId: { not: bannedUserId },
            OR: [
                { ipAddress: { in: ips } },
                ...(fingerprints.length > 0 ? [{ fingerprint: { in: fingerprints } }] : []),
            ],
        },
        select: { userId: true, ipAddress: true, fingerprint: true },
    })

    // Group by user
    const userMap = new Map<string, { ips: Set<string>; fingerprints: Set<string> }>()
    for (const log of linkedLogs) {
        if (!userMap.has(log.userId)) {
            userMap.set(log.userId, { ips: new Set(), fingerprints: new Set() })
        }
        const entry = userMap.get(log.userId)!
        if (ips.includes(log.ipAddress)) entry.ips.add(log.ipAddress)
        if (log.fingerprint && fingerprints.includes(log.fingerprint)) entry.fingerprints.add(log.fingerprint)
    }

    // Create flags for each linked user
    for (const [linkedUserId, matches] of userMap) {
        const reasons: string[] = []
        if (matches.ips.size > 0) reasons.push(`Shared IP(s): ${[...matches.ips].join(", ")}`)
        if (matches.fingerprints.size > 0) reasons.push(`Shared fingerprint`)

        // Check if similar flag already exists
        const existing = await prisma.userFlag.findFirst({
            where: {
                userId: linkedUserId,
                type: "ban_evasion",
                resolved: false,
                metadata: { contains: bannedUserId },
            },
        })

        if (!existing) {
            await prisma.userFlag.create({
                data: {
                    userId: linkedUserId,
                    type: "ban_evasion",
                    severity: "critical",
                    message: `Possible ban evasion — shares connection data with banned user.`,
                    metadata: JSON.stringify({
                        bannedUserId,
                        sharedIps: [...matches.ips],
                        sharedFingerprints: [...matches.fingerprints],
                    }),
                },
            })
        }
    }
}

// ─── Flag Resolution ────────────────────────────────────

export async function resolveFlag(flagId: string) {
    const session = await requireStaff()

    const flag = await prisma.userFlag.findUnique({ where: { id: flagId }, select: { userId: true, type: true, message: true, resolved: true } })
    if (!flag) throw new Error("Flag not found")
    if (flag.resolved) throw new Error("Flag is already resolved")

    await prisma.userFlag.update({
        where: { id: flagId },
        data: {
            resolved: true,
            resolvedAt: new Date(),
            resolvedBy: session.user.id,
        },
    })

    await createAuditLog({
        actorId: session.user.id,
        action: "flag.resolve",
        targetId: flag?.userId,
        targetType: "flag",
        description: `Resolved ${flag?.type || "unknown"} flag: ${flag?.message || flagId}`,
        metadata: { flagId, flagType: flag?.type, flagMessage: flag?.message },
    })

    revalidatePath("/admin/users")
    return { success: true }
}

export async function getUserFlags(userId: string) {
    await requireStaff()
    return prisma.userFlag.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
    })
}

export async function getUserConnectionLogs(userId: string, page: number, pageSize: number) {
    await requireStaff()

    const safePage = Math.max(1, Math.floor(page) || 1)
    const safePageSize = Math.min(100, Math.max(1, Math.floor(pageSize) || 20))

    const [logs, total] = await Promise.all([
        prisma.connectionLog.findMany({
            where: { userId },
            orderBy: { createdAt: "desc" },
            skip: (safePage - 1) * safePageSize,
            take: safePageSize,
        }),
        prisma.connectionLog.count({ where: { userId } }),
    ])

    return { logs, total }
}
