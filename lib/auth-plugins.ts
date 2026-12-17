import { createAuthEndpoint } from "better-auth/api"
import { setSessionCookie } from "better-auth/cookies"
import { APIError } from "better-auth/api"
import type { BetterAuthPlugin } from "better-auth"
import { z } from "zod"

import { hashMagicToken } from "@/lib/magic-token"

export type MagicLinkRow = {
  userId: string
  answerId: string
  expiresAt: Date
}

/** Where magic links live: Prisma in the app, an array in tests. */
export type MagicStore = {
  findByHash(hash: Buffer): Promise<MagicLinkRow | null>
}

/**
 * Sessions made from a magic link are `limited`: they can list and open
 * answers (still locked), pause a question and delete an answer, and nothing
 * else until the password elevates them. The endpoint is server-only
 * (`scope: "server"`): it is reached through POST /api/magic, never through
 * /api/auth.
 */
export function honneMagic(store: MagicStore) {
  return {
    id: "honne-magic",
    endpoints: {
      redeemMagicLink: createAuthEndpoint(
        "/honne/magic",
        {
          method: "POST",
          body: z.object({ token: z.string().max(100) }),
          metadata: { scope: "server" },
        },
        async (ctx) => {
          const invalid = () =>
            new APIError("BAD_REQUEST", { message: "invalid_link" })
          const hash = hashMagicToken(ctx.body.token)
          if (!hash) throw invalid()
          const link = await store.findByHash(hash)
          if (!link || link.expiresAt.getTime() < Date.now()) throw invalid()
          const user = await ctx.context.internalAdapter.findUserById(
            link.userId,
          )
          if (!user) throw invalid()

          // Someone already signed in as this user in full keeps what they have.
          const cookieToken = await ctx.getSignedCookie(
            ctx.context.authCookies.sessionToken.name,
            ctx.context.secret,
          )
          const current = cookieToken
            ? await ctx.context.internalAdapter.findSession(cookieToken)
            : null
          if (
            current &&
            current.user.id === user.id &&
            current.session.expiresAt.getTime() > Date.now() &&
            !(current.session as { limited?: boolean }).limited
          ) {
            return ctx.json({ answerId: link.answerId, limited: false })
          }

          // overrideAll: otherwise the field's default (false) wins over the override.
          const session = await ctx.context.internalAdapter.createSession(
            user.id,
            false,
            { limited: true },
            true,
          )
          await setSessionCookie(ctx, { session, user })
          return ctx.json({ answerId: link.answerId, limited: true })
        },
      ),
    },
  } satisfies BetterAuthPlugin
}
