import * as React from "react"
import { cn } from "@/lib/utils"

const MetallicCard = React.forwardRef<
    HTMLDivElement,
    React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
    <div
        ref={ref}
        className={cn(
            "rounded-2xl bg-metallic text-foreground shadow-2xl border border-white/10 overflow-hidden",
            className
        )}
        {...props}
    />
))
MetallicCard.displayName = "MetallicCard"

const MetallicCardHeader = React.forwardRef<
    HTMLDivElement,
    React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
    <div
        ref={ref}
        className={cn("flex flex-col space-y-1.5 p-8", className)}
        {...props}
    />
))
MetallicCardHeader.displayName = "MetallicCardHeader"

const MetallicCardTitle = React.forwardRef<
    HTMLParagraphElement,
    React.HTMLAttributes<HTMLHeadingElement>
>(({ className, ...props }, ref) => (
    <h3
        ref={ref}
        className={cn(
            "text-2xl font-semibold leading-none tracking-tight text-white/90",
            className
        )}
        {...props}
    />
))
MetallicCardTitle.displayName = "MetallicCardTitle"

const MetallicCardDescription = React.forwardRef<
    HTMLParagraphElement,
    React.HTMLAttributes<HTMLParagraphElement>
>(({ className, ...props }, ref) => (
    <p
        ref={ref}
        className={cn("text-sm text-chrome-400 mt-2", className)}
        {...props}
    />
))
MetallicCardDescription.displayName = "MetallicCardDescription"

const MetallicCardContent = React.forwardRef<
    HTMLDivElement,
    React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
    <div ref={ref} className={cn("p-8 pt-0", className)} {...props} />
))
MetallicCardContent.displayName = "MetallicCardContent"

const MetallicCardFooter = React.forwardRef<
    HTMLDivElement,
    React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
    <div
        ref={ref}
        className={cn("flex flex-col items-center p-8 pt-0 gap-4", className)}
        {...props}
    />
))
MetallicCardFooter.displayName = "MetallicCardFooter"

export {
    MetallicCard,
    MetallicCardHeader,
    MetallicCardFooter,
    MetallicCardTitle,
    MetallicCardDescription,
    MetallicCardContent,
}
