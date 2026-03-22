import { auth } from "@/auth"
import { redirect } from "next/navigation"
import { AdminSidebar } from "@/components/AdminSidebar"

export default async function AdminLayout({
    children,
}: {
    children: React.ReactNode
}) {
    const session = await auth()

    // 1. Double verification check on the server
    if (!session?.user?.id || (!session?.user?.isAdmin && !session?.user?.isModerator)) {
        redirect("/")
    }

    return (
        <div className="w-full max-w-425 px-2 md:px-6 animate-in fade-in slide-in-from-bottom-4 duration-500 ease-out flex flex-col md:flex-row gap-4 md:gap-12 mt-4">
            <AdminSidebar isAdmin={session.user.isAdmin} />
            <main className="flex-1 min-w-0">
                {children}
            </main>
        </div>
    )
}
