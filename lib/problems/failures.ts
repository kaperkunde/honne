import "server-only"

import { serverReport } from "@kaperkunde/kaido"

import { getKaido } from "./kaido"

/**
 * Failures that stop people, reported by the server itself: one report per
 * kind and per (UTC) day. A report is one of the fixed texts below and an
 * error code, never an error's message, which can hold an address or a text.
 */
const FAILURES = {
  "database-unreachable":
    "Honne's server cannot reach its database. Until it can, questions do not open, nobody can sign in and no answer is saved.",
  "mail-unreachable":
    "Honne's server cannot reach its mail server, or cannot sign in to it. Until it can, answers to people who have email notifications on are not saved, and no confirmation or password email goes out.",
  "answer-not-saved":
    "Honne's server could not save an answer or a reply, although it could reach its database and its mail server. The person who wrote it was told that it was not sent.",
} as const

export type Failure = keyof typeof FAILURES

const RETRY_MS = 10 * 60_000

type Seen = { day: string; retryAt: number }
type Holder = { honneFailures?: Map<Failure, Seen> }
// On globalThis: Next bundles a module once per route, and all share one count.
const seen = ((globalThis as unknown as Holder).honneFailures ??= new Map())

/**
 * Files the failure unless today's report is already in. Never throws, and
 * callers do not wait for it. The idempotency key is the same all day, so a
 * restart does not file a second one. While Kaido does not take it, it is
 * offered again at most every ten minutes.
 */
export async function reportFailure(
  failure: Failure,
  code?: string,
): Promise<void> {
  const kaido = getKaido()
  if (!kaido.enabled) return
  const now = Date.now()
  const day = new Date(now).toISOString().slice(0, 10)
  const last = seen.get(failure)
  if (last?.day === day && now < last.retryAt) return
  seen.set(failure, { day, retryAt: Infinity })
  const sent = await kaido.send(
    serverReport({
      problem: failure,
      text: FAILURES[failure],
      metadata: { code },
    }),
    { idempotencyKey: `honne:${failure}:${day}` },
  )
  if (!sent.ok) seen.set(failure, { day, retryAt: now + RETRY_MS })
}

/** For tests. */
export function resetFailures(): void {
  seen.clear()
}

const field = (value: unknown, name: string): unknown =>
  value && typeof value === "object"
    ? (value as Record<string, unknown>)[name]
    : undefined

/** An error's code when it looks like one: letters, digits and _ only. */
const codeOf = (error: unknown): string | undefined => {
  const code = field(error, "code")
  return /^\w{1,40}$/.test(String(code ?? "")) ? String(code) : undefined
}

/** What the MariaDB adapter says when no connection could be made. */
const UNREACHABLE_KINDS = new Set([
  "AuthenticationFailed",
  "DatabaseAccessDenied",
  "DatabaseDoesNotExist",
  "TooManyConnections",
])
/** The driver's own codes: connecting took too long; the pool got no connection. */
const UNREACHABLE_CODES = new Set(["45012", "45028"])

/** The code of an error that means "no database", from the adapter or from Prisma; else null. */
export function databaseUnreachable(error: unknown): string | null {
  // Prisma's own: a transaction that could not even start.
  if (codeOf(error) === "P2028") return "P2028"
  const adapterError =
    field(field(error, "meta"), "driverAdapterError") ?? error
  const cause = field(adapterError, "cause")
  const code = codeOf(cause)
  if (code && UNREACHABLE_CODES.has(code)) return code
  const kind = field(cause, "kind")
  return typeof kind === "string" && UNREACHABLE_KINDS.has(kind) ? kind : null
}

const MAIL_CODES = new Set([
  "EAUTH",
  "ECONNECTION",
  "EDNS",
  "ENOAUTH",
  "EPROTOCOL",
  "ESOCKET",
  "ETIMEDOUT",
  "ETLS",
])

/** The code of an error that means "no mail server"; null when it refused one message. */
export function mailUnreachable(error: unknown): string | null {
  const code = codeOf(error)
  return code && MAIL_CODES.has(code) ? code : null
}

/** The row an answer or reply belongs to was deleted meanwhile: nobody's fault. */
const GONE = new Set(["P2003", "P2025"])

/**
 * An answer or a reply was lost. A database or mail server that is away has
 * its own report, made where it was noticed.
 */
export function reportNotSaved(error: unknown): void {
  const code = codeOf(error)
  if (code && GONE.has(code)) return
  if (databaseUnreachable(error) || mailUnreachable(error)) return
  void reportFailure("answer-not-saved", code)
}
