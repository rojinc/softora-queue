"use client"

import { useState, useTransition } from "react"
import { toggleAdmin, deleteUser } from "@/app/(authenticated)/admin/actions"
import { unlinkSteamHex } from "@/app/(authenticated)/actions/steam"
import { useRouter } from "next/navigation"
import { Dialog } from "@/components/ui/Dialog"

interface UserProfileActionsProps {
    userId: string
    userName: string
    isAdmin: boolean
    hasSteamHex: boolean
    viewerIsAdmin?: boolean
}

type DialogType = "admin" | "steam" | "delete" | null

export function UserProfileActions({ userId, userName, isAdmin, hasSteamHex, viewerIsAdmin = false }: UserProfileActionsProps) {
    const [isPending, startTransition] = useTransition()
    const router = useRouter()

    const [activeDialog, setActiveDialog] = useState<DialogType>(null)
    const [error, setError] = useState<string | null>(null)

    const handleConfirm = () => {
        setError(null)
        startTransition(async () => {
            try {
                if (activeDialog === "admin") {
                    await toggleAdmin(userId, isAdmin)
                    setActiveDialog(null)
                } else if (activeDialog === "steam") {
                    await unlinkSteamHex(userId)
                    setActiveDialog(null)
                } else if (activeDialog === "delete") {
                    await deleteUser(userId)
                    router.push('/admin/users')
                }
            } catch (err) {
                setError(err instanceof Error ? err.message : "An action failed.")
            }
        })
    }

    const closeDialog = () => {
        if (!isPending) {
            setActiveDialog(null)
            setError(null)
        }
    }

    return (
        <>
            {/* Admin Toggle - admin only */}
            {viewerIsAdmin && (
            <div className="flex flex-col gap-2">
                <span className="text-sm text-chrome-300 font-medium">Administrator Privileges</span>
                <p className="text-xs text-chrome-500 mb-2">Granting admin gives this user full access to the control panel.</p>
                <button
                    disabled={isPending}
                    onClick={() => setActiveDialog("admin")}
                    className="w-full px-4 py-2.5 text-sm font-medium border border-white/10 rounded bg-white/5 hover:bg-white/10 hover:text-white transition-colors disabled:opacity-50"
                >
                    {isAdmin ? "Revoke System Admin" : "Grant System Admin"}
                </button>
            </div>
            )}

            {/* Steam Unlink - admin only */}
            {viewerIsAdmin && (
            <div className="flex flex-col gap-2">
                <span className="text-sm text-chrome-300 font-medium">Steam Authorization</span>
                <p className="text-xs text-chrome-500 mb-2">Forcefully unlinking removes their server allowlist capability.</p>
                <button
                    disabled={isPending || !hasSteamHex}
                    onClick={() => setActiveDialog("steam")}
                    className="w-full px-4 py-2.5 text-sm font-medium border border-brand-gold/20 rounded bg-brand-gold/5 text-brand-gold hover:bg-brand-gold/20 hover:text-brand-gold-light transition-colors disabled:opacity-50"
                >
                    {hasSteamHex ? "Unlink Steam Account" : "No Steam Linked"}
                </button>
            </div>
            )}

            {/* Account Delete - admin only */}
            {viewerIsAdmin && (
            <div className="flex flex-col gap-2 md:col-span-2 mt-2 pt-4 border-t border-brand-red/20">
                <span className="text-sm text-[#ff4d4f] font-medium">Account Erasure</span>
                <p className="text-xs text-[#ff4d4f]/70 mb-2">This permanently destroys the user record. Cannot be undone.</p>
                <button
                    disabled={isPending}
                    onClick={() => setActiveDialog("delete")}
                    className="w-full px-4 py-2.5 text-sm font-medium border border-brand-red/40 rounded bg-brand-red/20 text-[#ff4d4f] hover:bg-brand-red/40 hover:text-red-300 transition-colors disabled:opacity-50"
                >
                    Delete Complete Account
                </button>
            </div>
            )}

            {/* The Unified Dialog */}
            <Dialog
                isOpen={activeDialog !== null}
                onClose={closeDialog}
                title={
                    activeDialog === "admin" ? (isAdmin ? "Revoke Admin Access" : "Grant Admin Access") :
                        activeDialog === "steam" ? "Unlink Steam Account" :
                            activeDialog === "delete" ? "Delete User Account" : ""
                }
                description={
                    activeDialog === "admin" ? `Are you sure you want to ${isAdmin ? 'revoke admin access from' : 'grant admin access to'} ${userName}? Warning: This status might be overridden by the Discord bot on next sync.` :
                        activeDialog === "steam" ? `Are you sure you want to forcefully unlink the Steam Hex from ${userName}? They will have to re-link it to play.` :
                            activeDialog === "delete" ? `Are you sure you want to permanently delete ${userName}? This action cannot be undone and will destroy all their records.` : ""
                }
                footer={
                    <>
                        <button
                            onClick={closeDialog}
                            disabled={isPending}
                            className="px-4 py-2 text-sm font-medium text-chrome-400 hover:text-white transition-colors disabled:opacity-50"
                        >
                            Cancel
                        </button>
                        <button
                            onClick={handleConfirm}
                            disabled={isPending}
                            className={`px-4 py-2 text-sm font-medium rounded transition-colors disabled:opacity-50 ${activeDialog === "delete"
                                    ? "bg-brand-red hover:bg-red-800 text-white"
                                    : activeDialog === "steam"
                                        ? "bg-brand-gold hover:bg-brand-gold-light text-chrome-950"
                                        : "bg-white/10 hover:bg-white/20 text-white"
                                }`}
                        >
                            {isPending ? "Processing..." : "Confirm Action"}
                        </button>
                    </>
                }
            >
                {error && (
                    <div className="mt-2 p-3 bg-brand-red/20 border border-brand-red/40 rounded text-[#ff4d4f] text-sm">
                        {error}
                    </div>
                )}
            </Dialog>
        </>
    )
}
