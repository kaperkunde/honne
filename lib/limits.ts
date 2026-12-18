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
  /** /api/r/open and the other answerer thread calls; misses count too. */
  threadOpenPerIp: { max: 30, windowMs: MINUTE },
  followupPerIp: { max: 5, windowMs: 10 * MINUTE },
  followupPerThread: { max: 20, windowMs: HOUR },
  /** Follow-up notification emails, shared by every thread of one question and by one asker. */
  followupMailPerQuestion: { max: 60, windowMs: HOUR },
  followupMailPerUser: { max: 60, windowMs: HOUR },
  replyPerUser: { max: 30, windowMs: 10 * MINUTE },
  replyMailPerUser: { max: 20, windowMs: HOUR },
  replyMailPerThread: { max: 5, windowMs: HOUR },
} as const satisfies Record<string, Rule>

/** The size caps the answer and question forms and routes share. */
export const CAPS = {
  answerText: 4000,
  name: 80,
  email: 254,
  question: 200,
  note: 1000,
  ciphertextBytes: 12 * 1024,
  /** Messages in one reply thread, the answerer's own copy not counted. */
  threadMessages: 100,
  /** A thread message is the padded text plus version, nonce and tag (41 bytes). */
  threadCipherBytes: 12 * 1024 + 41,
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

/** /api/r/*: 30/min per client, hits and misses alike, so the lookup cannot be guessed at speed. */
export function limitThreadOpen(headers: Headers): LimitResult {
  return hit("thread-ip", ipHash(headers), RULES.threadOpenPerIp)
}

/** An answerer's follow-up: 5 per 10 min per (thread, client); 20 per hour per thread. Keyed by answer id, never the lookup token. */
export function limitFollowup(answerId: string, headers: Headers): LimitResult {
  const perThread = hit("followup-thread", answerId, RULES.followupPerThread)
  if (!perThread.allowed) return perThread
  return hit(
    "followup-ip",
    `${answerId}:${ipHash(headers)}`,
    RULES.followupPerIp,
  )
}

/** Notification emails for follow-ups: 60/hour per question and per asker. Past that they still store, with no email. */
export function limitFollowupMail(
  questionId: string,
  userId: string,
): LimitResult {
  const perQuestion = hit(
    "followupmail-question",
    questionId,
    RULES.followupMailPerQuestion,
  )
  if (!perQuestion.allowed) return perQuestion
  return hit("followupmail-user", userId, RULES.followupMailPerUser)
}

/** The asker's replies: 30 per 10 min per account. */
export function limitReply(userId: string): LimitResult {
  return hit("reply-user", userId, RULES.replyPerUser)
}

/** Emailed replies, each of which sends mail to an address the server cannot check: 20/hour per account, 5/hour per thread. */
export function limitReplyMail(userId: string, answerId: string): LimitResult {
  const perUser = hit("replymail-user", userId, RULES.replyMailPerUser)
  if (!perUser.allowed) return perUser
  return hit("replymail-thread", answerId, RULES.replyMailPerThread)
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
