import { auth } from "@/auth"
import { redirect } from "next/navigation"
import { PillNav } from "@/components/PillNav"
import { QueuePositionWidget } from "@/components/QueuePositionWidget"
import { ConnectionTracker } from "@/components/ConnectionTracker"

export default async function AuthenticatedLayout({
    children,
}: {
    children: React.ReactNode
}) {
    const session = await auth()

    if (!session) {
        redirect("/")
    }

    return (
        <div className="relative min-h-screen">
            {/* Ambient lighting matched to brand gold/red shared across all authenticated pages */}
            <div className="fixed top-0 left-0 w-full h-full overflow-hidden pointer-events-none z-0">
                <div className="absolute top-[10%] left-[20%] w-[30%] h-[40%] rounded-full bg-brand-gold/5 blur-[120px]" />
                <div className="absolute bottom-[20%] right-[10%] w-[40%] h-[40%] rounded-full bg-brand-red/10 blur-[120px]" />
            </div>

            <div className="relative z-10 pt-20 md:pt-32 px-4 md:px-6 pb-6 flex flex-col items-center min-h-screen">
                <PillNav user={session.user} />
                {children}
            </div>

            <QueuePositionWidget />
            <ConnectionTracker />
        </div>
    )
}
