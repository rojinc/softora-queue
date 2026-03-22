import NextAuth, { type DefaultSession } from "next-auth"
import Discord from "next-auth/providers/discord"
import { PrismaAdapter } from "@auth/prisma-adapter"
import { prisma } from "@/lib/prisma"
import { DISCORD_PLACEHOLDER_GUILD_ID } from "@/lib/discord"
import { createAuditLog } from "@/lib/audit"

// In-memory cache to debounce Role Sync fetches across RSC concurrent calls
// This is necessary because Next.js React Server Components (RSCs) don't save cookies,
// meaning 'token.roleSyncAt' will remain stale across navigations and trigger updates too often.
// Exposed via globalThis so the Discord Gateway bot (server.mjs) can invalidate entries on role change.
const ROLE_SYNC_CACHE_MAX = 10000
if (!globalThis.__roleSyncCache) {
    globalThis.__roleSyncCache = new Map<string, number>()
}
const roleSyncCache = globalThis.__roleSyncCache as Map<string, number>

declare module "next-auth" {
  interface Session {
    user: {
      id: string
      isAdmin: boolean
      isModerator: boolean
      steamHex?: string | null
    } & DefaultSession["user"]
  }
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: PrismaAdapter(prisma),
  session: { strategy: "jwt" },
  providers: [
    Discord({
      clientId: process.env.DISCORD_CLIENT_ID,
      clientSecret: process.env.DISCORD_CLIENT_SECRET,
    }),
  ],
  callbacks: {
    async jwt({ token, user, account }) {
      // 1. Initial Sign In - Bind DB User data to JWT
      if (user && account?.provider === "discord") {
        const dbUser = await prisma.user.findUnique({ where: { id: user.id } })
        token.id = user.id
        token.discordId = account.providerAccountId
        token.steamHex = dbUser?.steamHex
        token.isAdmin = dbUser?.isAdmin || false
        token.isModerator = dbUser?.isModerator || false
        token.roleSyncAt = dbUser?.roleSyncAt?.getTime() || 0

        // Persist discordId to the User record if not already set
        if (!dbUser?.discordId) {
          await prisma.user.update({
            where: { id: user.id as string },
            data: { discordId: account.providerAccountId },
          })
        }

        await createAuditLog({
          actorId: user.id as string,
          action: "user.login",
          description: `User logged in via Discord (${account.providerAccountId})`,
          targetId: user.id as string,
          targetType: "user",
          metadata: { provider: "discord", discordId: account.providerAccountId },
        })
      }

      // 2. Real-Time Role Sync Check (Max 1 request per 60 seconds)
      const now = Date.now()
      const syncThreshold = 60 * 1000 // 60 Seconds
      const discordId = token.discordId as string

      // Use memory cache to override the old JWT token's roleSyncAt, since RSC auth() calls don't save cookies.
      const lastSync = roleSyncCache.get(discordId) || (token.roleSyncAt as number) || 0

      if (discordId && (now - lastSync > syncThreshold)) {
        // Optimistically set the cache to prevent concurrent requests in the same instance
        roleSyncCache.set(discordId, now)

        // Evict oldest entries if cache grows too large
        if (roleSyncCache.size > ROLE_SYNC_CACHE_MAX) {
          const entries = Array.from(roleSyncCache.entries())
          entries.sort((a, b) => a[1] - b[1])
          const overLimit = roleSyncCache.size - ROLE_SYNC_CACHE_MAX
          for (const [key] of entries.slice(0, overLimit)) {
            roleSyncCache.delete(key)
          }
        }
        const guildId = process.env.DISCORD_GUILD_ID
        const botToken = process.env.DISCORD_BOT_TOKEN
        const adminRoleId = process.env.DISCORD_ADMIN_ROLE_ID
        const moderatorRoleId = process.env.DISCORD_MODERATOR_ROLE_ID

        if (guildId && botToken && adminRoleId && guildId !== DISCORD_PLACEHOLDER_GUILD_ID) {
          try {
            const memberRes = await fetch(`https://discord.com/api/v10/guilds/${guildId}/members/${discordId}`, {
              headers: { Authorization: `Bot ${botToken}` },
              next: { revalidate: 0 } // Always fresh fetch
            } as RequestInit)

            if (memberRes.ok) {
              const memberData = await memberRes.json()
              const roles: string[] = memberData.roles || []
              const isAdmin = roles.includes(adminRoleId)
              const isModerator = moderatorRoleId ? roles.includes(moderatorRoleId) : false

              // 3. Database Sync Comparison
              // We need to fetch the current DB user entirely to check if it's actually different from what Discord says
              // since `token.isAdmin` may be stale across RSC calls.
              const dbUser = await prisma.user.findUnique({
                where: { id: token.id as string },
                select: { isAdmin: true, isModerator: true }
              })

              const dbIsAdmin = dbUser?.isAdmin || false
              const dbIsModerator = dbUser?.isModerator || false

              // Only update DB if the role status actually changed in the DB
              // This prevents Error 1020 from concurrent DB writes on page load
              if (dbIsAdmin !== isAdmin || dbIsModerator !== isModerator) {
                try {
                  await prisma.user.update({
                    where: { id: token.id as string },
                    data: {
                      isAdmin,
                      isModerator,
                      discordId,
                      roleSyncAt: new Date(now)
                    }
                  })
                } catch (e) {
                  // Ignore Prisma Error 1020 specific to this race condition
                  const code = e instanceof Error && 'code' in e ? (e as { code: string }).code : undefined
                  const message = e instanceof Error ? e.message : ''
                  if (code !== '1020' && !message.includes('1020')) {
                    console.error("Exception updating Discord admin role status to DB", e)
                  }
                }
              }

              token.isAdmin = isAdmin
              token.isModerator = isModerator
              token.roleSyncAt = now
              roleSyncCache.set(discordId, now) // Update cache to reflect successful sync
            }
          } catch (e) {
            console.error("Exception fetching Discord roles for Admin Sync", e)
          }
        }
      }

      return token
    },
    async session({ session, token }) {
      if (session.user && token.id) {
        session.user.id = token.id as string
        session.user.isAdmin = token.isAdmin as boolean
        session.user.isModerator = token.isModerator as boolean
        session.user.steamHex = token.steamHex as string | undefined | null
      }
      return session
    },
  },
})
