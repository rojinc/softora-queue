import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { createAuditLog } from "@/lib/audit"

async function verifySteamOpenId(params: URLSearchParams): Promise<boolean> {
    const verifyParams = new URLSearchParams(params)
    verifyParams.set("openid.mode", "check_authentication")

    const response = await fetch("https://steamcommunity.com/openid/login", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: verifyParams.toString(),
    })

    const text = await response.text()
    return text.includes("is_valid:true")
}

export async function GET(req: NextRequest) {
    const session = await auth()

    // Build the public-facing base URL
    const publicBase =
        process.env.AUTH_URL ||
        `${req.headers.get("x-forwarded-proto") || "https"}://${req.headers.get("x-forwarded-host") || req.headers.get("host")}`

    if (!session?.user?.id) {
        return NextResponse.redirect(new URL("/dashboard?error=unauthorized", publicBase))
    }

    const { searchParams } = new URL(req.url)

    // Verify it's a valid OpenID response from Steam
    const mode = searchParams.get("openid.mode")
    if (mode !== "id_res") {
        return NextResponse.redirect(new URL("/dashboard?error=steam_auth_failed", publicBase))
    }

    // Verify the OpenID response signature with Steam's servers
    const isValid = await verifySteamOpenId(searchParams)
    if (!isValid) {
        return NextResponse.redirect(new URL("/dashboard?error=steam_auth_failed", publicBase))
    }

    const claimedId = searchParams.get("openid.claimed_id")
    if (!claimedId) {
        return NextResponse.redirect(new URL("/dashboard?error=steam_id_missing", publicBase))
    }

    // Extract Steam64 ID (e.g. https://steamcommunity.com/openid/id/76561198000000000)
    const match = claimedId.match(/\/id\/(\d+)$/)
    if (!match || !match[1]) {
        return NextResponse.redirect(new URL("/dashboard?error=steam_id_invalid", publicBase))
    }

    const steam64Id = match[1]

    try {
        // Convert Steam64 ID to FiveM Steam Hex
        // The toString(16) of a Steam64 ID naturally starts with '1100001'
        const steamHex = BigInt(steam64Id).toString(16).toLowerCase()

        // Check if Hex is already linked to someone else on the server
        const existing = await prisma.user.findUnique({
            where: { steamHex }
        })

        if (existing && existing.id !== session.user.id) {
            // Flag both users for duplicate Steam linking attempt
            await prisma.userFlag.create({
                data: {
                    userId: session.user.id,
                    type: "duplicate_steam",
                    severity: "critical",
                    message: `Attempted to link Steam hex ${steamHex} which is already linked to another account.`,
                    metadata: JSON.stringify({
                        steamHex,
                        existingUserId: existing.id,
                        existingUserName: existing.name,
                    }),
                },
            })
            await prisma.userFlag.create({
                data: {
                    userId: existing.id,
                    type: "duplicate_steam",
                    severity: "warning",
                    message: `Another account attempted to link the same Steam hex ${steamHex}.`,
                    metadata: JSON.stringify({
                        steamHex,
                        attemptingUserId: session.user.id,
                    }),
                },
            })

            await createAuditLog({
                actorId: session.user.id,
                action: "user.steam_link_blocked",
                description: `Attempted to link Steam hex ${steamHex} already linked to ${existing.name ?? existing.id}`,
                targetId: existing.id,
                targetType: "user",
                metadata: { steamHex, existingUserId: existing.id, existingUserName: existing.name },
            })

            return NextResponse.redirect(new URL("/dashboard?error=steam_already_linked", publicBase))
        }

        // Save Hex to Database natively
        await prisma.user.update({
            where: { id: session.user.id },
            data: { steamHex }
        })

        await createAuditLog({
            actorId: session.user.id,
            action: "user.steam_link",
            description: `Successfully linked Steam hex ${steamHex}`,
            targetId: session.user.id,
            targetType: "user",
            metadata: { steamHex, steam64Id },
        })

        // Success - Bounce back to dashboard
        return NextResponse.redirect(new URL("/dashboard?success=steam_linked", publicBase))

    } catch (e) {
        console.error("Failed to parse Steam ID or save to DB:", e)
        return NextResponse.redirect(new URL("/dashboard?error=internal_server_error", publicBase))
    }
}
