import { describe, expect, it } from "vitest"

import {
  CAPS,
  RULES,
  ipHash,
  labelHash,
  limitAnswer,
  limitAuth,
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
})
