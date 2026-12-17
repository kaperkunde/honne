import { beforeEach, describe, expect, it, vi } from "vitest"

const handler = vi.hoisted(() => vi.fn(async () => new Response("{}")))
vi.mock("better-auth/next-js", () => ({
  toNextJsHandler: () => ({ GET: handler, POST: handler }),
}))
vi.mock("@/lib/auth", () => ({ getAuth: () => ({}) }))

import { POST } from "@/app/api/auth/[...all]/route"

const SITE = "http://localhost:3000"
const post = (path: string, body: unknown, ip: string, extra = {}) =>
  POST(
    new Request(`${SITE}/api/auth${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "sec-fetch-site": "same-origin",
        "x-forwarded-for": ip,
        ...extra,
      },
      body: JSON.stringify(body),
    }),
  )

beforeEach(() => handler.mockClear())

describe("/api/auth catch-all", () => {
  it("limits /send-verification-email per email", async () => {
    const email = `victim-${Math.random()}@example.com`
    const statuses: number[] = []
    for (let i = 0; i < 12; i++) {
      // A different client each time: only the per-email limit can stop it.
      statuses.push(
        (await post("/send-verification-email", { email }, `10.1.0.${i}`))
          .status,
      )
    }
    expect(statuses.slice(0, 10).every((s) => s === 200)).toBe(true)
    expect(statuses[10]).toBe(429)
    expect(handler).toHaveBeenCalledTimes(10)
  })

  it("limits passkey verification per client", async () => {
    const statuses: number[] = []
    for (let i = 0; i < 22; i++)
      statuses.push(
        (await post("/passkey/verify-authentication", {}, "10.2.0.1")).status,
      )
    expect(statuses.filter((s) => s === 429).length).toBeGreaterThan(0)
  })

  it("refuses a body over the cap before Better Auth sees it", async () => {
    const res = await post(
      "/sign-in/email",
      { email: "a@b.co", password: "x".repeat(40_000) },
      "10.3.0.1",
    )
    expect(res.status).toBe(413)
    expect(handler).not.toHaveBeenCalled()
  })
})
