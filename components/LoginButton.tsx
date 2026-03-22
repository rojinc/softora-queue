"use client"

import * as React from "react"
import { signIn } from "next-auth/react"
import { MetallicButton } from "./MetallicButton"

export function LoginButton() {
    const [isLoading, setIsLoading] = React.useState(false)

    const handleLogin = async () => {
        setIsLoading(true)
        await signIn("discord", { callbackUrl: "/dashboard" })
    }

    return (
        <MetallicButton
            onClick={handleLogin}
            disabled={isLoading}
            className="w-full cursor-pointer"
        >
            {isLoading ? "Redirecting..." : "Login with Discord"}
        </MetallicButton>
    )
}
