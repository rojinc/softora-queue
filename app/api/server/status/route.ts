import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { clearServerQueue, publishEnrichedQueueEvent } from "@/lib/queue"
import { createAuditLog } from "@/lib/audit"

/**
 * POST /api/server/status
 *
 * Called by the FiveM resource to report server lifecycle events.
 * Controls the server status from the FiveM side so the queue system
 * stays in sync with the actual game server state.
 *
 * Body: { apiKey: string, event: "started" | "stopping" }
 *
 * "stopping" → sets server status to "restarting", clears all queue data,
 *   closes player sessions, and invalidates reconnect priority.
 * "started"  → sets server status back to "online", allowing queue joins.
 */
export async function POST(request: Request) {
    let body: Record<string, unknown>
    try {
        body = await request.json()
    } catch {
        return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 })
    }

    const apiKey = typeof body.apiKey === "string" ? body.apiKey.trim() : ""
    const event = typeof body.event === "string" ? body.event.trim() : ""

    if (!apiKey) {
        return NextResponse.json({ error: "apiKey is required" }, { status: 400 })
    }

    if (!event || !["started", "stopping"].includes(event)) {
        return NextResponse.json(
            { error: "event must be 'started' or 'stopping'" },
            { status: 400 }
        )
    }

    const server = await prisma.server.findUnique({ where: { apiKey } })
    if (!server) {
        return NextResponse.json({ error: "Invalid API key" }, { status: 403 })
    }

    if (event === "stopping") {
        // If the server is in maintenance mode, keep it in maintenance —
        // the FiveM process stopping doesn't change admin-set maintenance.
        // Use "restarting" (not "offline") so that any in-flight heartbeats
        // won't auto-transition the server back to online (heartbeat only
        // transitions offline→online, never restarting→online).
        const newStatus = server.status === "maintenance" ? "maintenance" : "restarting"

        await prisma.server.update({
            where: { id: server.id },
            data: { status: newStatus },
        })

        // Cancel the heartbeat stale timer — the server reported a clean stop
        const clearTimer = (globalThis as Record<string, unknown>).__clearHeartbeatTimer as
            ((serverId: string) => void) | undefined
        clearTimer?.(server.id)

        // Full wipe: Redis queue data + DB sessions, with isRestart=true
        // so reconnect priority is invalidated for pre-restart sessions
        await clearServerQueue(server.id, true)

        // Notify web clients instantly so dashboards update without waiting for poll.
        // clearServerQueue() already publishes queue:update, so only the status payload is needed here.
        await publishEnrichedQueueEvent({ type: "server:status", serverId: server.id, data: { status: newStatus } })

        await createAuditLog({
            actorId: null,
            action: "server.stopped",
            description: `FiveM server "${server.name}" stopped — status set to ${newStatus}, queue cleared`,
            targetId: server.id,
            targetType: "server",
            metadata: { serverId: server.id, serverName: server.name, event, status: newStatus },
        })

        return NextResponse.json({
            success: true,
            status: newStatus,
            message: `Server marked as ${newStatus}, queue cleared`,
        })
    }

    // event === "started"
    // If the server is in maintenance mode, keep it in maintenance.
    // The FiveM process starting doesn't override admin-set maintenance.
    const startStatus = server.status === "maintenance" ? "maintenance" : "online"

    await prisma.server.update({
        where: { id: server.id },
        data: {
            status: startStatus,
            lastHeartbeatAt: new Date(),
        },
    })

    // Clear any lingering queue data from before the restart to ensure
    // a clean slate — entries may have survived if the stop event was missed.
    await clearServerQueue(server.id, true)

    // Notify web clients that the server is back.
    // clearServerQueue() already publishes queue:update, so only the status payload is needed here.
    await publishEnrichedQueueEvent({ type: "server:status", serverId: server.id, data: { status: startStatus } })

    await createAuditLog({
        actorId: null,
        action: "server.started",
        description: `FiveM server "${server.name}" started — status: ${startStatus}`,
        targetId: server.id,
        targetType: "server",
        metadata: { serverId: server.id, serverName: server.name, event, status: startStatus },
    })

    return NextResponse.json({
        success: true,
        status: startStatus,
        message: `Server is ${startStatus}`,
    })
}
