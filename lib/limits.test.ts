import { describe, expect, it } from "vitest"

import {
  CAPS,
  RULES,
  ipHash,
  labelHash,
  limitAnswer,
  limitAuth,
  limitFollowup,
  limitFollowupMail,
  limitReply,
  limitReplyMail,
  limitThreadOpen,
} from "./limits"

const h = (ip: string) => new Headers({ "x-forwarded-for": ip })

describe("rate limits", () => {
  it("never keeps the address, only a keyed hash", () => {
    const a = ipHash(h("203.0.113.7"))
    expect(a).toMatch(/^[0-9a-f]{32}$/)
    expect(a).not.toContain("203")
    expect(ipHash(h("203.0.113.7"))).toBe(a)
    expect(ipHash(h("203.0.113.8"))).not.toBe(a)
    expect(labelHash("A@b.c")).toBe(labelHash(" a@B.c "))
  })

  it("allows 5 answers per 10 minutes per link and client", () => {
    const slug = `slug-${Math.random()}`
    const results = Array.from({ length: 6 }, () =>
      limitAnswer(slug, h("198.51.100.1")),
    )
    expect(results.slice(0, 5).every((r) => r.allowed)).toBe(true)
    expect(results[5].allowed).toBe(false)
    expect(results[5].retryAfterMs).toBeGreaterThan(0)
    // Another client on the same link is separate.
    expect(limitAnswer(slug, h("198.51.100.2")).allowed).toBe(true)
  })

  it("limits sign-in attempts per email", () => {
    const email = `${Math.random()}@example.com`
    const out = Array.from({ length: 11 }, (_, i) =>
      limitAuth(h(`192.0.2.${i + 1}`), email),
    )
    expect(out.slice(0, 10).every((r) => r.allowed)).toBe(true)
    expect(out[10].allowed).toBe(false)
  })

  it("has the planned constants", () => {
    expect(RULES.answerPerIp).toEqual({ max: 5, windowMs: 600_000 })
    expect(RULES.answerPerLink).toEqual({ max: 60, windowMs: 3_600_000 })
    expect(RULES.authPerIp.max).toBe(20)
    expect(RULES.authPerEmail).toEqual({ max: 10, windowMs: 900_000 })
    expect(CAPS).toMatchObject({
      answerText: 4000,
      name: 80,
      email: 254,
      question: 200,
      note: 1000,
    })
  })

  it("limits thread lookups to 30 per minute per client", () => {
    const out = Array.from({ length: 31 }, () =>
      limitThreadOpen(h("198.51.100.77")),
    )
    expect(out.slice(0, 30).every((r) => r.allowed)).toBe(true)
    expect(out[30].allowed).toBe(false)
    expect(limitThreadOpen(h("198.51.100.78")).allowed).toBe(true)
  })

  it("limits follow-ups per client and per thread", () => {
    const id = `a-${Math.random()}`
    const own = Array.from({ length: 6 }, () =>
      limitFollowup(id, h("198.51.100.9")),
    )
    expect(own.slice(0, 5).every((r) => r.allowed)).toBe(true)
    expect(own[5].allowed).toBe(false)
    const busy = `a-${Math.random()}`
    const many = Array.from({ length: 21 }, (_, i) =>
      limitFollowup(busy, h(`203.0.113.${i + 1}`)),
    )
    expect(many.slice(0, 20).every((r) => r.allowed)).toBe(true)
    expect(many[20].allowed).toBe(false)
  })

  it("limits replies per account and emailed replies per thread", () => {
    const user = `u-${Math.random()}`
    const out = Array.from({ length: 31 }, () => limitReply(user))
    expect(out.slice(0, 30).every((r) => r.allowed)).toBe(true)
    expect(out[30].allowed).toBe(false)
    const u2 = `u-${Math.random()}`
    const thread = `a-${Math.random()}`
    const mails = Array.from({ length: 6 }, () => limitReplyMail(u2, thread))
    expect(mails.slice(0, 5).every((r) => r.allowed)).toBe(true)
    expect(mails[5].allowed).toBe(false)
    expect(limitReplyMail(u2, `a-${Math.random()}`).allowed).toBe(true)
  })

  it("caps follow-up notification emails per question and per asker", () => {
    const q = `q-${Math.random()}`
    const u = `u-${Math.random()}`
    const out = Array.from({ length: 61 }, () => limitFollowupMail(q, u))
    expect(out.slice(0, 60).every((r) => r.allowed)).toBe(true)
    expect(out[60].allowed).toBe(false)
    // Another question of the same asker shares the per-asker budget only.
    expect(
      limitFollowupMail(`q-${Math.random()}`, `u-${Math.random()}`).allowed,
    ).toBe(true)
  })

  it("has the thread constants", () => {
    expect(RULES.threadOpenPerIp).toEqual({ max: 30, windowMs: 60_000 })
    expect(RULES.followupPerIp).toEqual({ max: 5, windowMs: 600_000 })
    expect(RULES.followupPerThread).toEqual({ max: 20, windowMs: 3_600_000 })
    expect(RULES.replyPerUser).toEqual({ max: 30, windowMs: 600_000 })
    expect(RULES.replyMailPerUser).toEqual({ max: 20, windowMs: 3_600_000 })
    expect(RULES.replyMailPerThread).toEqual({ max: 5, windowMs: 3_600_000 })
    expect(RULES.followupMailPerQuestion).toEqual({
      max: 60,
      windowMs: 3_600_000,
    })
    expect(RULES.followupMailPerUser).toEqual({ max: 60, windowMs: 3_600_000 })
    expect(CAPS.threadMessages).toBe(100)
    expect(CAPS.threadCipherBytes).toBe(CAPS.ciphertextBytes + 41)
  })
})
