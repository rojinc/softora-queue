import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/auth"

export async function GET(req: NextRequest) {
    const session = await auth()

    if (!session?.user?.id) {
        return NextResponse.redirect(new URL("/dashboard", req.url))
    }

    // Build the public-facing base URL.
    // Behind a reverse proxy, req.url uses the internal address (127.0.0.1).
    // Use AUTH_URL or X-Forwarded headers to get the real public URL.
    const publicBase =
        process.env.AUTH_URL ||
        `${req.headers.get("x-forwarded-proto") || "https"}://${req.headers.get("x-forwarded-host") || req.headers.get("host")}`

    // Steam OpenID config
    const returnTo = `${publicBase}/api/auth/steam/callback`

    // The "realm" represents the host site asking for authentication
    const realm = `${publicBase}/`

    const steamLoginUrl = new URL("https://steamcommunity.com/openid/login")
    steamLoginUrl.searchParams.append("openid.ns", "http://specs.openid.net/auth/2.0")
    steamLoginUrl.searchParams.append("openid.claimed_id", "http://specs.openid.net/auth/2.0/identifier_select")
    steamLoginUrl.searchParams.append("openid.identity", "http://specs.openid.net/auth/2.0/identifier_select")
    steamLoginUrl.searchParams.append("openid.return_to", returnTo)
    steamLoginUrl.searchParams.append("openid.realm", realm)
    steamLoginUrl.searchParams.append("openid.mode", "checkid_setup")

    return NextResponse.redirect(steamLoginUrl.toString())
}
