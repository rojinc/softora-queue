"use client"

import { useEffect, useRef } from "react"

/**
 * Invisible component that collects a browser fingerprint and sends it
 * along with the page request so the server can log IP + fingerprint.
 * Runs once per session (stored in sessionStorage).
 */
export function ConnectionTracker() {
    const sent = useRef(false)

    useEffect(() => {
        if (sent.current) return
        if (typeof window === "undefined") return

        // Only log once per browser session
        const key = "softora_cl"
        if (sessionStorage.getItem(key)) return

        sent.current = true

        const collect = async () => {
            try {
                const fp = await generateFingerprint()
                await fetch("/api/connection-log", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ fingerprint: fp }),
                })
                sessionStorage.setItem(key, "1")
            } catch {
                // Silently fail — this is non-critical telemetry
            }
        }

        // Delay slightly to not block page render
        const timer = setTimeout(collect, 2000)
        return () => clearTimeout(timer)
    }, [])

    return null
}

/**
 * Generate a simple but effective browser fingerprint hash.
 * Combines canvas, WebGL, screen, timezone, and navigator properties.
 * This is NOT meant to be unbreakable — it's a deterrent for casual evasion.
 */
async function generateFingerprint(): Promise<string> {
    const components: string[] = []

    // Screen properties
    components.push(`${screen.width}x${screen.height}x${screen.colorDepth}`)
    components.push(Intl.DateTimeFormat().resolvedOptions().timeZone)
    components.push(navigator.language)
    components.push(String(navigator.hardwareConcurrency || 0))
    components.push(String((navigator as unknown as Record<string, unknown>).deviceMemory || 0))
    components.push((navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform || navigator.platform || "")

    // Canvas fingerprint
    try {
        const canvas = document.createElement("canvas")
        canvas.width = 200
        canvas.height = 50
        const ctx = canvas.getContext("2d")
        if (ctx) {
            ctx.textBaseline = "alphabetic"
            ctx.fillStyle = "#f60"
            ctx.fillRect(125, 1, 62, 20)
            ctx.fillStyle = "#069"
            ctx.font = "11pt Arial"
            ctx.fillText("SoftoraQ,./;'[]", 2, 15)
            ctx.fillStyle = "rgba(102, 204, 0, 0.7)"
            ctx.font = "18pt Arial"
            ctx.fillText("SoftoraQ,./;'[]", 4, 45)
            components.push(canvas.toDataURL())
        }
    } catch {
        // Canvas blocked
    }

    // WebGL renderer
    try {
        const canvas = document.createElement("canvas")
        const gl = canvas.getContext("webgl") || canvas.getContext("experimental-webgl")
        if (gl && gl instanceof WebGLRenderingContext) {
            const debugInfo = gl.getExtension("WEBGL_debug_renderer_info")
            if (debugInfo) {
                components.push(gl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL) || "")
                components.push(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || "")
            }
        }
    } catch {
        // WebGL blocked
    }

    // Hash all components together
    const raw = components.join("|||")
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw))
    return Array.from(new Uint8Array(hash)).map((b) => b.toString(16).padStart(2, "0")).join("")
}
