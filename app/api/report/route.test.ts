import { createFakeKaido } from "@kaperkunde/kaido/testing"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const session = vi.hoisted(() => ({ get: vi.fn() }))
vi.mock("@/lib/session", () => ({ getSession: session.get }))

import { resetKaido } from "@/lib/problems/kaido"
import { resetReportRoute } from "@/lib/problems/route"

import { GET, POST } from "./route"

const SLUG = "Tk3x9_aQ2m"
const IP = "203.0.113.9"
const fake = createFakeKaido({ anonymous: true })

function request(body?: unknown, over: Record<string, string> = {}) {
  return new Request("http://localhost:3000/api/report", {
    method: body ? "POST" : "GET",
    headers: {
      "content-type": "application/json",
      "sec-fetch-site": "same-origin",
      "x-forwarded-for": IP,
      "user-agent": "SecretBrowser/9.9",
      referer: `http://localhost:3000/q/${SLUG}`,
      ...over,
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
}

beforeEach(() => {
  fake.reset()
  session.get.mockReset().mockResolvedValue(null)
  vi.stubEnv("KAIDO_URL", fake.url)
  vi.stubEnv("KAIDO_API_KEY", fake.key)
  vi.stubGlobal("fetch", fake.fetch)
  resetKaido()
  resetReportRoute()
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  resetKaido()
  resetReportRoute()
})

describe("/api/report", () => {
  it("is off without settings", async () => {
    vi.stubEnv("KAIDO_API_KEY", "")
    resetKaido()
    resetReportRoute()
    expect(await (await GET(request())).json()).toEqual({
      enabled: false,
      signedIn: false,
    })
    expect((await POST(request({ text: "Hello" }))).status).toBe(503)
  })

  it("sends a visitor's words and the kind of page, and nothing else", async () => {
    const res = await POST(
      request({
        text: `The button at https://honne.test/q/${SLUG} is broken`,
        page: `/q/${SLUG}`,
      }),
    )
    expect(res.status).toBe(200)
    const [report, ...rest] = fake.reports
    expect(rest).toEqual([])
    expect(report).toEqual({
      reporter: expect.stringMatching(/^visitor:[0-9a-f]{32}$/),
      text: "The button at https://honne.test/q/[hidden] is broken",
      metadata: { source: "person", page: "/q/[slug]" },
    })
  })

  it("names no page for an address that is not one of Honne's", async () => {
    await POST(request({ text: "Lost", page: `/typo/${SLUG}` }))
    expect(fake.reports[0].metadata).toEqual({ source: "person" })
  })

  it("never trusts an address that was typed", async () => {
    await POST(request({ text: "An idea", email: "maya@example.com" }))
    expect(fake.reports[0]).toMatchObject({
      email: "maya@example.com",
      emailTrusted: false,
    })
  })

  it("sends a signed-in person's own address, whatever the form says", async () => {
    session.get.mockResolvedValue({
      session: {},
      user: { id: "u1", email: "kevin@example.com", emailVerified: true },
    })
    expect((await (await GET(request())).json()).signedIn).toBe(true)
    await POST(request({ text: "An idea", email: "maya@example.com" }))
    expect(fake.reports[0]).toMatchObject({
      reporter: "user:u1",
      email: "kevin@example.com",
      emailTrusted: true,
    })
  })

  it("still takes a report while the session cannot be read", async () => {
    session.get.mockRejectedValue(new Error("no database"))
    expect((await GET(request())).status).toBe(200)
    expect((await POST(request({ text: "It is down" }))).status).toBe(200)
    expect(fake.reports).toHaveLength(1)
  })

  it("refuses another site, and one address that sends too many", async () => {
    const cross = request({ text: "x" }, { "sec-fetch-site": "cross-site" })
    expect((await POST(cross)).status).toBe(403)
    const from = { "x-forwarded-for": "198.51.100.7" }
    for (let i = 0; i < 10; i++)
      expect((await POST(request({ text: `n${i}` }, from))).status).toBe(200)
    expect((await POST(request({ text: "more" }, from))).status).toBe(429)
    expect((await POST(request({ text: "me" }))).status).toBe(200)
  })
})
