import { startStatsSink, type StatsSink } from "@kaperkunde/stats/testing"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { handleBeacon, resetBeacon } from "./beacon"
import {
  getAnonStats,
  getStats,
  recordAnswererPageView,
  recordAskerEvent,
  recordFollowupSent,
  recordQuestionPageView,
  recordReplyLinkMade,
  recordSignupStep,
  resetStats,
} from "./index"

const SLUG = "Tk3x9_aQ2m"
const BROWSER =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36"

let sink: StatsSink
beforeEach(async () => {
  sink = await startStatsSink()
  vi.stubEnv("TOKENS_URL", sink.url)
  vi.stubEnv("TOKENS_APP_KEY", "test-key")
  vi.stubEnv("STATS_HMAC_SECRET", "test-secret")
  resetStats()
  resetBeacon()
})
afterEach(async () => {
  vi.unstubAllEnvs()
  resetStats()
  resetBeacon()
  await sink.close()
})

const requestHeaders = () =>
  new Headers({
    host: "honne.kaperkun.de",
    "user-agent": BROWSER,
    "x-forwarded-for": "203.0.113.9",
    "cf-ipcountry": "NL",
    referer: `https://chat.example/room?from=${SLUG}`,
    cookie: "x=1",
  })

function beacon(body: unknown, headers = requestHeaders()) {
  headers.set("content-type", "application/json")
  return handleBeacon(
    new Request("https://honne.kaperkun.de/api/stats", {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    }),
  )
}

describe("answerers' page view", () => {
  it("arrives as the template, with no visitor, country, referrer or attributes", async () => {
    await recordQuestionPageView(requestHeaders())
    await getAnonStats().flush()
    const [event, ...rest] = await sink.waitForEvents(1)
    expect(rest).toEqual([])
    expect(event).toMatchObject({ kind: "pageview", path: "/q/[slug]" })
    expect(event.visitor).toBeFalsy()
    expect(event.country).toBeUndefined()
    expect(event.referrerHost).toBeUndefined()
    expect(event.attrs).toBeUndefined()
    expect(event.journey).toBeUndefined()
    expect(JSON.stringify(event)).not.toContain(SLUG)
    expect(JSON.stringify(event)).not.toContain("203.0.113.9")
  })

  it("records the reply page as /r, with no visitor or attributes", async () => {
    await recordAnswererPageView(requestHeaders(), "/r")
    await getAnonStats().flush()
    const [event, ...rest] = await sink.waitForEvents(1)
    expect(rest).toEqual([])
    expect(event).toMatchObject({ kind: "pageview", path: "/r" })
    expect(event.visitor).toBeFalsy()
    expect(event.country).toBeUndefined()
    expect(event.referrerHost).toBeUndefined()
    expect(event.attrs).toBeUndefined()
    expect(JSON.stringify(event)).not.toContain("203.0.113.9")
    // No device, browser or system for /r: a record cannot be matched to a message by it.
    expect(JSON.stringify(event)).not.toMatch(/Chrome|Linux/i)
  })

  it("counts reply links and follow-ups as bare events on the anonymous instance", async () => {
    await recordReplyLinkMade(requestHeaders())
    await recordFollowupSent(requestHeaders())
    expect(getStats().queued()).toBe(0)
    await getAnonStats().flush()
    const events = await sink.waitForEvents(2)
    expect(events.map((e) => [e.name, e.path]).sort()).toEqual([
      ["followup_sent", "/r"],
      ["reply_link_made", "/q/[slug]"],
    ])
    for (const e of events) {
      expect(e.attrs).toBeUndefined()
      expect(e.visitor).toBeFalsy()
      expect(e.country).toBeUndefined()
      expect(JSON.stringify(e)).not.toMatch(/Chrome|Linux/i)
    }
  })

  it("records nothing when Do Not Track is on, and nothing for robots", async () => {
    const dnt = requestHeaders()
    dnt.set("dnt", "1")
    await recordQuestionPageView(dnt)
    const bot = requestHeaders()
    bot.set("user-agent", "Googlebot/2.1 (+http://www.google.com/bot.html)")
    await recordQuestionPageView(bot)
    expect(getAnonStats().queued()).toBe(0)
  })
})

describe("the beacon", () => {
  it("turns a real question address into the template, without a visitor", async () => {
    const res = await beacon({
      t: "pageview",
      path: `/q/${SLUG}`,
      journey: "0123456789abcdef",
      referrer: "https://chat.example/",
      attrs: { slug: SLUG },
    })
    expect(res.status).toBe(204)
    await getAnonStats().flush()
    const [event] = await sink.waitForEvents(1)
    expect(event.path).toBe("/q/[slug]")
    expect(event.visitor).toBeFalsy()
    expect(event.attrs).toBeUndefined()
    expect(event.referrerHost).toBeUndefined()
    expect(event.journey).toBeUndefined()
    expect(JSON.stringify(event)).not.toContain(SLUG)
  })

  it("treats /r like the question page: the fragment is cut and no visitor is kept", async () => {
    await beacon({
      t: "event",
      path: "/r#k=abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQ",
      name: "report_clicked",
      referrer: "https://chat.example/",
    })
    await getAnonStats().flush()
    const [event] = await sink.waitForEvents(1)
    expect(event.path).toBe("/r")
    expect(event.visitor).toBeFalsy()
    expect(event.referrerHost).toBeUndefined()
    expect(JSON.stringify(event)).not.toContain("abcdefghijkl")
  })

  it("templates asker pages, keeps a daily visitor hash, drops attributes and codes", async () => {
    await beacon({
      t: "pageview",
      path: "/a/cm1x8answerid",
      ref: "friend42",
      attrs: { id: "cm1x8answerid" },
    })
    await getStats().flush()
    const [event] = await sink.waitForEvents(1)
    expect(event.path).toBe("/a/[answerId]")
    expect(event.visitor).toMatch(/^[0-9a-f]{16}$/)
    expect(event.visitor).not.toContain("203")
    expect(event.attrs).toBeUndefined()
    expect(event.ref).toBeUndefined()
  })

  it("records the funnel steps and report_clicked, and drops anything else", async () => {
    await beacon({ t: "step", path: "/", funnel: "signup", step: "landing" })
    await beacon({ t: "event", path: "/q/abc", name: "report_clicked" })
    await beacon({ t: "event", path: "/", name: "question_created" })
    await beacon({ t: "pageview", path: "/some/typed/thing" })
    await beacon({ t: "pageview", path: "/api/questions" })
    await getStats().flush()
    await getAnonStats().flush()
    const events = await sink.waitForEvents(2)
    expect(events.map((e) => [e.name, e.path]).sort()).toEqual([
      ["landing", "/"],
      ["report_clicked", "/q/[slug]"],
    ])
    expect(sink.events()).toHaveLength(2)
  })
})

describe("asker events", () => {
  it("count with no attributes", async () => {
    await recordAskerEvent(requestHeaders(), "question_created")
    await recordAskerEvent(requestHeaders(), "reply_sent")
    await recordSignupStep(requestHeaders(), "first_question")
    await getStats().flush()
    const events = await sink.waitForEvents(3)
    expect(events.map((e) => e.name).sort()).toEqual([
      "first_question",
      "question_created",
      "reply_sent",
    ])
    for (const e of events) expect(e.attrs).toBeUndefined()
  })
})

describe("without configuration", () => {
  it("is a no-op", async () => {
    vi.unstubAllEnvs()
    resetStats()
    await recordQuestionPageView(requestHeaders())
    await recordAskerEvent(requestHeaders(), "question_deleted")
    expect(getStats().enabled).toBe(false)
    expect(getStats().queued()).toBe(0)
    expect(getAnonStats().queued()).toBe(0)
  })
})
