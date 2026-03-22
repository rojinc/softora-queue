import { auth } from "@/auth"
import { redirect } from "next/navigation"

export default async function ServersLayout({
    children,
}: {
    children: React.ReactNode
}) {
    const session = await auth()
    if (!session?.user?.isAdmin) redirect("/admin/tickets")

    return <>{children}</>
}
