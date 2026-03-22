"use client"

import * as React from "react"
import * as DropdownMenu from "@radix-ui/react-dropdown-menu"
import { User } from "lucide-react"
import { signOut } from "next-auth/react"
import Link from "next/link"
import Image from "next/image"

interface UserNavDropdownProps {
    user: {
        name?: string | null
        email?: string | null
        image?: string | null
        isAdmin?: boolean
    }
}

export function UserNavDropdown({ user }: UserNavDropdownProps) {
    return (
        <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
                <button
                    className="relative h-10 w-10 rounded-full overflow-hidden border border-white/10 ring-offset-chrome-950 transition-all hover:ring-2 hover:ring-white/20 hover:ring-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/20 focus-visible:ring-offset-2 ml-2"
                    aria-label="User menu"
                >
                    {user?.image ? (
                        <Image
                            src={user.image}
                            alt={user.name || "Avatar"}
                            width={40}
                            height={40}
                            className="h-full w-full object-cover"
                        />
                    ) : (
                        <div className="flex h-full w-full items-center justify-center bg-chrome-800 text-white">
                            <User className="h-4 w-4" />
                        </div>
                    )}
                </button>
            </DropdownMenu.Trigger>

            <DropdownMenu.Portal>
                <DropdownMenu.Content
                    className="z-50 min-w-48 overflow-hidden rounded-xl border border-brand-gold/20 bg-chrome-950/95 p-1 text-foreground shadow-2xl backdrop-blur-xl animate-in fade-in-80 zoom-in-95 data-[side=bottom]:slide-in-from-top-2"
                    align="start"
                    sideOffset={8}
                >
                    <div className="flex items-center justify-start gap-2 p-3 pb-2">
                        <div className="flex flex-col space-y-0.5 leading-none">
                            {user.name && (
                                <p className="font-medium text-sm text-white">{user.name}</p>
                            )}
                            {user.email && (
                                <p className="w-37.5 truncate text-xs text-chrome-400">
                                    {user.email}
                                </p>
                            )}
                        </div>
                    </div>

                    <DropdownMenu.Separator className="my-1 h-px bg-brand-gold/10" />

                    <Link href="/manage-account" passHref legacyBehavior>
                        <DropdownMenu.Item className="relative flex cursor-default select-none items-center rounded-md px-2 py-2 text-sm text-chrome-300 outline-none transition-colors hover:bg-brand-gold/10 hover:text-brand-gold-light focus:bg-brand-gold/10 focus:text-brand-gold-light data-disabled:pointer-events-none data-disabled:opacity-50 w-full text-left">
                            Manage Account
                        </DropdownMenu.Item>
                    </Link>

                    <DropdownMenu.Separator className="my-1 h-px bg-brand-gold/10" />

                    <DropdownMenu.Item
                        onClick={() => signOut({ callbackUrl: "/" })}
                        className="relative flex cursor-default select-none items-center rounded-md px-2 py-2 text-sm text-[#ff4444] outline-none transition-colors hover:bg-brand-red/30 hover:text-[#ff8888] focus:bg-brand-red/30 focus:text-[#ff8888] data-disabled:pointer-events-none data-disabled:opacity-50"
                    >
                        <span>Log out</span>
                    </DropdownMenu.Item>
                </DropdownMenu.Content>
            </DropdownMenu.Portal>
        </DropdownMenu.Root >
    )
}
