"use client"

import { useSearchParams } from "next/navigation"

export function LinkSteamPrompt() {
    const searchParams = useSearchParams()
    const errorParam = searchParams.get('error')

    const getErrorMessage = () => {
        if (!errorParam) return null
        switch (errorParam) {
            case 'steam_already_linked': return "This Steam account is already linked to another player on the server!"
            case 'steam_auth_failed': return "Failed to authenticate with Steam. Please try again."
            case 'steam_id_missing': return "Steam did not return an account ID."
            case 'internal_server_error': return "A server error occurred while linking your account."
            default: return "An unknown error occurred while linking Steam."
        }
    }

    const errorMessage = getErrorMessage()

    return (
        <div className="mb-8 w-full flex flex-col gap-2">
            {errorMessage && (
                <div className="bg-brand-red/20 border border-brand-red/40 rounded-lg p-4 text-[#ff4d4f] text-sm animate-in fade-in slide-in-from-top-2">
                    <span className="font-bold">Link Error: </span> {errorMessage}
                </div>
            )}

            <div className="bg-brand-gold/10 border border-brand-gold/30 rounded-lg p-6 flex flex-col sm:flex-row items-center justify-between gap-4">
                <div>
                    <h2 className="text-xl font-bold text-brand-gold flex items-center gap-2">
                        <span className="relative flex h-3 w-3">
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-brand-gold opacity-75"></span>
                            <span className="relative inline-flex rounded-full h-3 w-3 bg-brand-gold-light"></span>
                        </span>
                        Action Required: Link Steam Account
                    </h2>
                    <p className="text-chrome-300 text-sm mt-1">
                        You must physically link your Steam account to play on the server. Your Steam Hex is required for allowlisting.
                    </p>
                </div>

                {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- API route requires full navigation for Steam OpenID redirect */}
                <a
                    href="/api/auth/steam"
                    className="shrink-0 px-6 py-2.5 bg-brand-gold hover:bg-brand-gold-light text-chrome-950 font-bold rounded shadow-lg transition-colors flex items-center gap-2 group"
                >
                    <svg
                        viewBox="0 0 16 16"
                        fill="currentColor"
                        className="w-5 h-5 transition-transform group-hover:scale-110"
                    >
                        <path d="M.329 10.333A8.01 8.01 0 0 0 7.99 16C12.414 16 16 12.418 16 8s-3.586-8-8.009-8A8.006 8.006 0 0 0 0 7.468l.003.006 4.304 1.769A2.2 2.2 0 0 1 5.62 8.88l1.96-2.844-.001-.04a3.046 3.046 0 0 1 3.042-3.043 3.046 3.046 0 0 1 3.042 3.043 3.047 3.047 0 0 1-3.111 3.044l-2.804 2a2.223 2.223 0 0 1-3.075 2.11 2.22 2.22 0 0 1-1.312-1.568L.33 10.333Z" />
                        <path d="M4.868 12.683a1.715 1.715 0 0 0 1.318-3.165 1.7 1.7 0 0 0-1.263-.02l1.023.424a1.261 1.261 0 1 1-.97 2.33l-.99-.41a1.7 1.7 0 0 0 .882.84Zm3.726-6.687a2.03 2.03 0 0 0 2.027 2.029 2.03 2.03 0 0 0 2.027-2.029 2.03 2.03 0 0 0-2.027-2.027 2.03 2.03 0 0 0-2.027 2.027m2.03-1.527a1.524 1.524 0 1 1-.002 3.048 1.524 1.524 0 0 1 .002-3.048" />
                    </svg>
                    Link Steam Now
                </a>
            </div>
        </div>
    )
}
