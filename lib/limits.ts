import { createHmac, randomBytes } from "node:crypto"

import { checkRateLimit, clientIpFromHeaders } from "@kaperkunde/security"

/**
 * Rate limits, in memory only. A client address is never stored: it is turned
 * into HMAC-SHA256(k, ip) where k is 32 random bytes made when the process
 * starts and written nowhere. A restart forgets everything.
 */
type Holder = { honneIpKey?: Buffer }
const holder = globalThis as unknown as Holder
// On globalThis: Next bundles a module once per route, and every bundle must share one key.
const key = (holder.honneIpKey ??= randomBytes(32))

/** An opaque, per-process label for a client; never the address itself. */
export function ipHash(headers: Headers): string {
  const ip = clientIpFromHeaders(headers, {
    trustedProxies: process.env.TRUSTED_PROXIES,
  })
  return createHmac("sha256", key).update(ip).digest("hex").slice(0, 32)
}

/** The same for a label like an email address, so memory keys never hold one. */
export function labelHash(value: string): string {
  return createHmac("sha256", key)
    .update(value.trim().toLowerCase())
    .digest("hex")
    .slice(0, 32)
}

export type Rule = { max: number; windowMs: number }
const MINUTE = 60_000
const HOUR = 60 * MINUTE

/** Fixed constants, not asker settings. */
export const RULES = {
  answerPerIp: { max: 5, windowMs: 10 * MINUTE },
  answerPerLink: { max: 60, windowMs: HOUR },
  authPerIp: { max: 20, windowMs: MINUTE },
  authPerEmail: { max: 10, windowMs: 15 * MINUTE },
  magicPerIp: { max: 20, windowMs: MINUTE },
  ogPerIp: { max: 30, windowMs: MINUTE },
  unknownSlugPerIp: { max: 30, windowMs: MINUTE },
  accountPerIp: { max: 10, windowMs: 15 * MINUTE },
} as const satisfies Record<string, Rule>

/** The size caps the answer and question forms and routes share. */
export const CAPS = {
  answerText: 4000,
  name: 80,
  email: 254,
  question: 200,
  note: 1000,
  ciphertextBytes: 12 * 1024,
} as const

export type LimitResult = { allowed: boolean; retryAfterMs: number }

function hit(name: string, id: string, rule: Rule): LimitResult {
  return checkRateLimit(`${name}:${id}`, rule)
}

/** 5 per 10 min per (link, client); 60 per hour per link. Both must pass. */
export function limitAnswer(slug: string, headers: Headers): LimitResult {
  const perLink = hit("answer-link", slug, RULES.answerPerLink)
  if (!perLink.allowed) return perLink
  return hit("answer-ip", `${slug}:${ipHash(headers)}`, RULES.answerPerIp)
}

/** /api/auth/params and sign-in: 20/min per client, 10/15 min per email. */
export function limitAuth(headers: Headers, email?: string): LimitResult {
  const perIp = hit("auth-ip", ipHash(headers), RULES.authPerIp)
  if (!perIp.allowed) return perIp
  if (email) return hit("auth-email", labelHash(email), RULES.authPerEmail)
  return perIp
}

/** The per-email half of `limitAuth`, for routes that read the email from the body after the per-client check. */
export function limitAuthEmail(email: string): LimitResult {
  return hit("auth-email", labelHash(email), RULES.authPerEmail)
}

/** Sign-up, reset and rekey: expensive writes. */
export function limitAccount(headers: Headers): LimitResult {
  return hit("account-ip", ipHash(headers), RULES.accountPerIp)
}

export function limitMagic(headers: Headers): LimitResult {
  return hit("magic-ip", ipHash(headers), RULES.magicPerIp)
}

export function limitOg(headers: Headers): LimitResult {
  return hit("og-ip", ipHash(headers), RULES.ogPerIp)
}

export function limitUnknownSlug(headers: Headers): LimitResult {
  return hit("slug-ip", ipHash(headers), RULES.unknownSlugPerIp)
}

/** 429 with Retry-After, for a refused LimitResult. */
export function tooMany(result: LimitResult): Response {
  return Response.json(
    { error: "rate_limited" },
    {
      status: 429,
      headers: {
        "Retry-After": String(
          Math.max(1, Math.ceil(result.retryAfterMs / 1000)),
        ),
        "Cache-Control": "no-store",
      },
    },
  )
}
