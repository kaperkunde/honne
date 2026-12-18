import { defineFunnel, isBot } from "@kaperkunde/stats"
import { createStats, type Stats } from "@kaperkunde/stats/server"

/**
 * Usage statistics, in the least revealing form that still answers "how is
 * Honne used": page views by route template, a sign-up funnel and a few
 * counted events. Never a slug, id, name, text or per-question attribute
 * (lib/stats/paths.ts is the one place addresses are collapsed).
 *
 * Two senders share one center:
 * - `getStats()` for askers and the landing/sign-up pages: the visitor number
 *   is a daily-rotating keyed hash, so a funnel can be joined within a day.
 * - `getAnonStats()` for answerers: no secret and no address, so there is no
 *   visitor number at all; `anonHeaders` also hides the country and referrer.
 * Without TOKENS_URL and TOKENS_APP_KEY every call is a no-op.
 */
export const signupFunnel = defineFunnel({
  key: "signup",
  name: "Sign-up",
  steps: [
    { event: "landing", label: "Landing page" },
    { event: "signup_started", label: "Sign-up page" },
    { event: "account_created", label: "Account created" },
    { event: "email_verified", label: "Email verified" },
    { event: "first_question", label: "First question created" },
  ],
})

/** Events a browser may send. The others are only recorded by the server. */
export const BEACON_EVENTS = ["report_clicked"]

function options() {
  return {
    centerUrl: process.env.TOKENS_URL,
    appKey: process.env.TOKENS_APP_KEY,
    ignore: ["/api/*"],
    funnels: [signupFunnel],
    events: BEACON_EVENTS,
    pages: { home: ["/"], lead: ["/sign-up"], ignore: [] },
    // Invite and referral codes are not used here: read none.
    refParams: [],
    onError: (error: unknown) => {
      console.warn(
        `[stats] ${error instanceof Error ? error.message : "failed"}`,
      )
    },
  }
}

let main: Stats | undefined
let anon: Stats | undefined

export function getStats(): Stats {
  main ??= createStats({
    ...options(),
    hmacSecret: process.env.STATS_HMAC_SECRET,
  })
  return main
}

/** No hmacSecret and no client address: a page view here has no visitor number. */
export function getAnonStats(): Stats {
  anon ??= createStats({ ...options(), clientIp: () => "" })
  return anon
}

/** For tests: forget the instances so the next call reads the environment again. */
export function resetStats(): void {
  main = undefined
  anon = undefined
}

const KEPT_HEADERS = [
  "user-agent", // robots are not counted; device, browser and system class
  "host",
  "x-forwarded-host",
  "dnt", // Do Not Track and Global Privacy Control are honoured
  "sec-gpc",
  "purpose",
  "sec-purpose",
  "next-router-prefetch",
  "x-middleware-prefetch",
]

/**
 * The few request headers an answerer's visit may be judged on. The address
 * (and with it any country), the referrer and every other header are dropped.
 */
export function anonHeaders(source: Headers, coarse = false): Headers {
  const out = new Headers()
  for (const name of KEPT_HEADERS) {
    const value = source.get(name)
    if (value) out.set(name, value)
  }
  // Coarse: robots are still left out, but no device, browser or system is
  // kept, so a record cannot be matched to a message by its browser.
  const agent = out.get("user-agent")
  if (coarse && agent && !isBot(agent)) out.set("user-agent", COARSE_AGENT)
  return out
}

/** A stand-in that passes the robot check and tells nothing about the visitor. */
const COARSE_AGENT = "Mozilla/5.0"

/** A page view of an answerer's page: template only, no visitor. */
export async function recordAnswererPageView(
  headers: Headers,
  path: "/q/[slug]" | "/r",
): Promise<void> {
  await getAnonStats().pageview(anonHeaders(headers, path === "/r"), {
    path,
    referrer: "",
    entry: true,
  })
}

/** A page view of the public question page: template only, no visitor. */
export async function recordQuestionPageView(headers: Headers): Promise<void> {
  await recordAnswererPageView(headers, "/q/[slug]")
}

/** An answerer made a private reply link: a count, nothing attached. */
export async function recordReplyLinkMade(headers: Headers): Promise<void> {
  await getAnonStats().event(anonHeaders(headers, true), "reply_link_made", {
    path: "/q/[slug]",
    referrer: "",
  })
}

/** An answerer posted a follow-up in a thread: a count, nothing attached. */
export async function recordFollowupSent(headers: Headers): Promise<void> {
  await getAnonStats().event(anonHeaders(headers, true), "followup_sent", {
    path: "/r",
    referrer: "",
  })
}

/** An answer was sent: a count, nothing attached. */
export async function recordAnswerSent(headers: Headers): Promise<void> {
  await getAnonStats().event(anonHeaders(headers), "answer_sent", {
    path: "/q/[slug]",
    referrer: "",
  })
}

export type AskerEvent =
  | "question_created"
  | "question_paused"
  | "question_deleted"
  | "link_regenerated"
  | "reply_sent"

/** A counted asker action. No ids, no attributes. */
export async function recordAskerEvent(
  headers: Headers,
  name: AskerEvent,
): Promise<void> {
  await getStats().event(headers, name)
}

export type SignupStep = "account_created" | "email_verified" | "first_question"

/** A sign-up funnel step the server saw. */
export async function recordSignupStep(
  headers: Headers,
  step: SignupStep,
): Promise<void> {
  await getStats().funnelStep(headers, signupFunnel.key, step)
}
