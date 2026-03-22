import { auth } from "@/auth"
import { redirect } from "next/navigation"
import { getOverviewStats } from "./overview-actions"
import { AdminOverviewClient } from "./AdminOverviewClient"

export default async function AdminDashboardPage() {
    const session = await auth()

    if (!session?.user?.id || (!session?.user?.isAdmin && !session?.user?.isModerator)) {
        redirect("/")
    }

    const data = await getOverviewStats()

    return (
        <div>
            <div className="mb-8 pl-2">
                <h1 className="text-3xl font-bold tracking-tight text-white mb-2">
                    Overview
                </h1>
                <p className="text-chrome-400">
                    System health, recent bans, flags & activity at a glance.
                </p>
            </div>

            <AdminOverviewClient data={data} />
        </div>
    )
}
