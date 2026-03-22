import { type VariantProps, cva } from "class-variance-authority"
import * as React from "react"

import { cn } from "@/lib/utils"

const metallicButtonVariants = cva(
    "relative inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-all focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 uppercase tracking-widest overflow-hidden group",
    {
        variants: {
            variant: {
                default:
                    "bg-linear-to-b from-[#3d1b1c] to-[#140909] text-brand-gold-light border border-brand-gold/20 shadow-[inset_0_1px_rgba(223,166,42,0.1),0_4px_10px_rgba(0,0,0,0.5)] hover:brightness-110 active:scale-[0.98] active:brightness-90",
                ghost: "hover:bg-white/5 hover:text-white text-[#a1a1aa]",
            },
            size: {
                default: "h-10 px-6 py-2",
                sm: "h-8 rounded-md px-3 text-xs",
                lg: "h-12 rounded-md px-8 text-base",
                icon: "h-9 w-9",
            },
        },
        defaultVariants: {
            variant: "default",
            size: "default",
        },
    }
)

export interface ButtonProps
    extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof metallicButtonVariants> {}

const MetallicButton = React.forwardRef<HTMLButtonElement, ButtonProps>(
    ({ className, variant, size, ...props }, ref) => {
        return (
            <button
                className={cn(metallicButtonVariants({ variant, size, className }))}
                ref={ref}
                {...props}
            >
                <div className="absolute inset-0 bg-linear-to-t from-transparent via-white/5 to-white/10 opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none" />
                <span className="relative z-10 flex min-h-0 min-w-0 items-center justify-center h-full w-full">
                    {props.children}
                </span>
            </button>
        )
    }
)
MetallicButton.displayName = "MetallicButton"

export { MetallicButton, metallicButtonVariants }
