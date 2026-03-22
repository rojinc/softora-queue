import { auth } from "@/auth"
import { redirect } from "next/navigation"
import Image from "next/image"
import { PillNav } from "@/components/PillNav"
import {
  MetallicCard,
  MetallicCardHeader,
  MetallicCardTitle,
  MetallicCardDescription,
  MetallicCardContent,
} from "@/components/MetallicCard"
import { LoginButton } from "@/components/LoginButton"

export default async function Home() {
  // If the user is already authenticated, redirect them to the dashboard immediately
  const session = await auth()
  if (session) {
    redirect("/dashboard")
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center p-6 relative bg-[#09090b]">
      {/* Ambient lighting matched to brand gold/red */}
      <div className="absolute top-0 left-0 w-full h-full overflow-hidden pointer-events-none z-0">
        <div className="absolute -top-[20%] -left-[10%] w-[50%] h-[50%] rounded-full bg-brand-red/10 blur-[120px]" />
        <div className="absolute top-[60%] -right-[10%] w-[40%] h-[60%] rounded-full bg-brand-gold/5 blur-[120px]" />
      </div>

      <PillNav />

      <div className="w-full max-w-sm relative z-10 animate-in fade-in zoom-in-95 duration-700 ease-out">
        <MetallicCard className="border border-white/10 shadow-2xl shadow-black/50 bg-chrome-900/80 backdrop-blur-xl">
          <MetallicCardHeader className="text-center pb-2 pt-10">
            {/* Brand Logo */}
            <div className="mx-auto mb-8 h-20 w-20 flex items-center justify-center relative">
              <Image
                src="/logo.png"
                alt="Softora Queue"
                width={80}
                height={80}
                className="object-contain drop-shadow-[0_0_20px_rgba(123,17,19,0.5)]"
                priority
              />
            </div>

            <MetallicCardTitle className="text-2xl font-medium tracking-tight text-white mb-2">
              Server Portal
            </MetallicCardTitle>
            <MetallicCardDescription className="text-[13px] text-chrome-400 px-4 font-light">
              Authenticate with your Discord account to access the server portal.
            </MetallicCardDescription>
          </MetallicCardHeader>
          <MetallicCardContent className="pt-8 pb-10 px-8">
            <LoginButton />
          </MetallicCardContent>
        </MetallicCard>

        {/* Subtle footer credit */}
        <div className="mt-8 text-center text-[11px] text-chrome-600 font-medium tracking-widest uppercase">
          FiveM Queue Management
        </div>
      </div>
    </main>
  )
}
