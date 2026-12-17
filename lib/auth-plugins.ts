import {
  APIError,
  createAuthEndpoint,
  createAuthMiddleware,
  getSessionFromCtx,
  setShouldSkipSessionRefresh,
} from "better-auth/api"
import { setSessionCookie } from "better-auth/cookies"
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

/** What a magic-link session lasts at most, whatever the link says. */
export const MAGIC_SESSION_MAX_MS = 7 * 24 * 60 * 60 * 1000

/**
 * The only Better Auth paths a limited (magic-link) session may use: signing
 * in or out, reading itself, verifying an email, the sign-in side of a
 * passkey, a password-reset request, and redeeming another link. Everything
 * else (passkey registration, update-user, revoking sessions, ...) needs the
 * password first.
 */
const LIMITED_MAY = [
  /^\/sign-in\/email$/,
  /^\/sign-out$/,
  /^\/get-session$/,
  /^\/verify-email$/,
  /^\/request-password-reset$/,
  /^\/passkey\/generate-authenticate-options$/,
  /^\/passkey\/verify-authentication$/,
  /^\/honne\/magic$/,
]

export function limitedMayUse(path: string): boolean {
  return LIMITED_MAY.some((p) => p.test(path))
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
    hooks: {
      before: [
        {
          // Every Better Auth path, through HTTP or `auth.api.*`.
          matcher: () => true,
          handler: createAuthMiddleware(async (ctx) => {
            const current = await getSessionFromCtx(ctx, {
              disableRefresh: true,
            })
            const limited =
              (current?.session as { limited?: boolean } | undefined)
                ?.limited === true
            if (!limited) return
            if (!limitedMayUse(ctx.path)) {
              throw new APIError("FORBIDDEN", { message: "limited_session" })
            }
            // A limited session never rolls: stop /get-session extending it.
            await setShouldSkipSessionRefresh(true)
          }),
        },
      ],
    },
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
          // Never longer than the link (7 days at most) and not rolling: the
          // hook above stops a limited session from being extended.
          const expiresAt = new Date(
            Math.min(
              link.expiresAt.getTime(),
              Date.now() + MAGIC_SESSION_MAX_MS,
            ),
          )
          const session = await ctx.context.internalAdapter.createSession(
            user.id,
            false,
            { limited: true, expiresAt },
            true,
          )
          await setSessionCookie(ctx, { session, user })
          return ctx.json({ answerId: link.answerId, limited: true })
        },
      ),
    },
  } satisfies BetterAuthPlugin
}
