import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { NextRequest, NextResponse } from "next/server"
import { headers } from "next/headers"
import { createAuditLog } from "@/lib/audit"

export async function POST(req: NextRequest) {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
        }

        const body = await req.json()
        const fingerprint = typeof body.fingerprint === "string" ? body.fingerprint.slice(0, 500) : null

        // Extract IP from headers (handles proxies)
        const headersList = await headers()
        const forwarded = headersList.get("x-forwarded-for")
        const realIp = headersList.get("x-real-ip")
        const ipAddress = forwarded?.split(",")[0]?.trim() || realIp || "unknown"

        const userAgent = headersList.get("user-agent") || null

        // Rate-limit: only log once per 10 minutes per user
        const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000)
        const recentLog = await prisma.connectionLog.findFirst({
            where: {
                userId: session.user.id,
                createdAt: { gt: tenMinutesAgo },
            },
            orderBy: { createdAt: "desc" },
        })

        if (recentLog) {
            // Update fingerprint if it changed (or was missing before)
            if (fingerprint && recentLog.fingerprint !== fingerprint) {
                await prisma.connectionLog.update({
                    where: { id: recentLog.id },
                    data: { fingerprint },
                })
            }
            return NextResponse.json({ logged: false, reason: "throttled" })
        }

        // Create connection log
        await prisma.connectionLog.create({
            data: {
                userId: session.user.id,
                ipAddress,
                fingerprint,
                userAgent,
            },
        })

        await createAuditLog({
            actorId: session.user.id,
            action: "user.connection_log",
            description: `Connection logged from IP ${ipAddress}`,
            targetId: session.user.id,
            targetType: "user",
            metadata: { ipAddress, hasFingerprint: !!fingerprint },
        })

        // ── Anti-Spoofing Checks ──

        // 1. Check if this fingerprint was seen on a banned user
        if (fingerprint) {
            const bannedFingerprints = await prisma.connectionLog.findMany({
                where: {
                    fingerprint,
                    userId: { not: session.user.id },
                    user: {
                        bansReceived: {
                            some: {
                                active: true,
                                OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
                            },
                        },
                    },
                },
                select: { userId: true },
                distinct: ["userId"],
            })

            for (const match of bannedFingerprints) {
                const existing = await prisma.userFlag.findFirst({
                    where: {
                        userId: session.user.id,
                        type: "fingerprint_match",
                        resolved: false,
                        metadata: { contains: match.userId },
                    },
                })

                if (!existing) {
                    await prisma.userFlag.create({
                        data: {
                            userId: session.user.id,
                            type: "fingerprint_match",
                            severity: "critical",
                            message: `Browser fingerprint matches a banned user's device.`,
                            metadata: JSON.stringify({ matchedBannedUserId: match.userId, fingerprint }),
                        },
                    })
                    const matchedFpUser = await prisma.user.findUnique({ where: { id: match.userId }, select: { name: true } })
                    await createAuditLog({
                        actorId: session.user.id,
                        action: "flag.created",
                        description: `Fingerprint match flag created - matches banned user ${matchedFpUser?.name ?? match.userId}`,
                        targetId: session.user.id,
                        targetType: "user",
                        metadata: { flagType: "fingerprint_match", matchedBannedUserId: match.userId, matchedBannedUserName: matchedFpUser?.name },
                    })
                }
            }
        }

        // 2. Check if this IP was seen on a banned user
        const bannedIps = await prisma.connectionLog.findMany({
            where: {
                ipAddress,
                userId: { not: session.user.id },
                user: {
                    bansReceived: {
                        some: {
                            active: true,
                            OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
                        },
                    },
                },
            },
            select: { userId: true },
            distinct: ["userId"],
        })

        for (const match of bannedIps) {
            const existing = await prisma.userFlag.findFirst({
                where: {
                    userId: session.user.id,
                    type: "ip_match",
                    resolved: false,
                    metadata: { contains: match.userId },
                },
            })

            if (!existing) {
                await prisma.userFlag.create({
                    data: {
                        userId: session.user.id,
                        type: "ip_match",
                        severity: "warning",
                        message: `IP address ${ipAddress} matches a banned user's connection.`,
                        metadata: JSON.stringify({ matchedBannedUserId: match.userId, ipAddress }),
                    },
                })
                const matchedIpUser = await prisma.user.findUnique({ where: { id: match.userId }, select: { name: true } })
                await createAuditLog({
                    actorId: session.user.id,
                    action: "flag.created",
                    description: `IP match flag created - matches banned user ${matchedIpUser?.name ?? match.userId}`,
                    targetId: session.user.id,
                    targetType: "user",
                    metadata: { flagType: "ip_match", matchedBannedUserId: match.userId, matchedBannedUserName: matchedIpUser?.name, ipAddress },
                })
            }
        }

        return NextResponse.json({ logged: true })
    } catch (error) {
        console.error("Connection log error:", error)
        return NextResponse.json({ error: "Internal error" }, { status: 500 })
    }
}
