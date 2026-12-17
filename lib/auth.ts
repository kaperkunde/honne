import { betterAuth } from "better-auth"
import type { BetterAuthOptions } from "better-auth"
import { prismaAdapter } from "better-auth/adapters/prisma"
import { passkey } from "@better-auth/passkey"

import { honneMagic, type MagicStore } from "@/lib/auth-plugins"
import { sendResetEmail, sendVerificationEmail } from "@/lib/email"
import { prisma } from "@/lib/prisma"
import { getSiteUrl } from "@/lib/site"
import { recordSignupStep } from "@/lib/stats"

const DAY = 24 * 60 * 60

export type AuthDeps = {
  database: BetterAuthOptions["database"]
  magic: MagicStore
  siteUrl: string
  secret: string
  sendVerification?: (to: string, url: string) => Promise<void>
  sendReset?: (to: string, url: string) => Promise<void>
}

/**
 * The Better Auth instance. The "password" it sees is the client-derived
 * authKey, never the real password; Better Auth hashes it again (scrypt), so a
 * database leak does not give a usable login.
 */
export function buildAuth(deps: AuthDeps) {
  const secure = deps.siteUrl.startsWith("https://")
  const host = new URL(deps.siteUrl).hostname
  return betterAuth({
    appName: "Honne",
    baseURL: deps.siteUrl,
    secret: deps.secret,
    database: deps.database,
    emailAndPassword: {
      enabled: true,
      autoSignIn: false,
      // The browser enforces the 12-character minimum on the real password;
      // what arrives here is a 43-character key.
      minPasswordLength: 20,
      maxPasswordLength: 128,
      resetPasswordTokenExpiresIn: 60 * 60,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, token }) => {
        // Our own page, not Better Auth's callback, so the token is only
        // ever used with POST /api/account/reset.
        await (deps.sendReset ?? sendResetEmail)(
          user.email,
          `${deps.siteUrl}/reset/${token}`,
        )
      },
    },
    emailVerification: {
      expiresIn: 3 * DAY,
      autoSignInAfterVerification: false,
      afterEmailVerification: async (_user, request) => {
        // A count in the sign-up funnel; the address and user are not passed on.
        if (request) await recordSignupStep(request.headers, "email_verified")
      },
      sendVerificationEmail: async ({ user, url }) => {
        await (deps.sendVerification ?? sendVerificationEmail)(user.email, url)
      },
    },
    session: {
      expiresIn: 180 * DAY,
      // Rolling: any request more than a day after the last extends it.
      updateAge: DAY,
      additionalFields: {
        limited: { type: "boolean", defaultValue: false, input: false },
      },
    },
    user: {
      additionalFields: {
        ageConfirmedAt: { type: "date", required: false, input: false },
        forgetAckAt: { type: "date", required: false, input: false },
        notifyByEmail: { type: "boolean", defaultValue: true, input: false },
        keyEpoch: { type: "number", defaultValue: 1, input: false },
      },
    },
    advanced: {
      // No IP address with a session, ever.
      ipAddress: { disableIpTracking: true },
      useSecureCookies: secure,
      cookiePrefix: "honne",
    },
    // Better Auth's logger can print the email of a failed sign-in: keep the
    // message, drop the details.
    logger: {
      level: "warn",
      log: (level, message) => {
        process.stderr.write(`[auth:${level}] ${message}\n`)
      },
    },
    // Our own in-memory limits (lib/limits.ts) run in front of the handler.
    rateLimit: { enabled: false },
    databaseHooks: {
      session: {
        create: {
          before: async (session) => ({
            data: { ...session, ipAddress: null, userAgent: null },
          }),
        },
      },
    },
    plugins: [
      passkey({ rpID: host, rpName: "Honne", origin: deps.siteUrl }),
      honneMagic(deps.magic),
    ],
  })
}

export type Auth = ReturnType<typeof buildAuth>

let instance: Auth | undefined

/** Made on first use, so `next build` needs no secret and no database. */
export function getAuth(): Auth {
  instance ??= buildAuth({
    database: prismaAdapter(prisma, { provider: "mysql" }),
    magic: {
      async findByHash(hash) {
        const row = await prisma.magicLink.findUnique({
          where: { tokenHash: new Uint8Array(hash) },
        })
        return row
          ? {
              userId: row.userId,
              answerId: row.answerId,
              expiresAt: row.expiresAt,
            }
          : null
      },
    },
    siteUrl: getSiteUrl(),
    secret: process.env.HONNE_AUTH_SECRET ?? "",
  })
  return instance
}
