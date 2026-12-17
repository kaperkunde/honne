import { describe, expect, it, vi } from "vitest"

import { newMagicToken } from "@/lib/magic-token"

import { redeemMagicLink, tokenFromHash } from "./magic"

describe("magic link on the page", () => {
  it("reads the token from the fragment only", () => {
    const t = newMagicToken()
    expect(tokenFromHash(`#t=${t}`)).toBe(t)
    expect(tokenFromHash(`#x=1&t=${t}`)).toBe(t)
    expect(tokenFromHash("")).toBeNull()
    expect(tokenFromHash("#t=short")).toBeNull()
  })

  it("posts the token in the body, never in the request URL", async () => {
    const t = newMagicToken()
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ answerId: "a1", limited: true }), {
          status: 200,
        }),
    )
    const result = await redeemMagicLink(
      `#t=${t}`,
      fetchMock as unknown as typeof fetch,
    )
    expect(result).toEqual({ answerId: "a1", limited: true })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ]
    expect(url).toBe("/api/magic")
    expect(url).not.toContain(t)
    expect(init.method).toBe("POST")
    expect(JSON.parse(init.body as string)).toEqual({ token: t })
    expect(JSON.stringify(init.headers ?? {})).not.toContain(t)
  })

  it("does nothing without a token", async () => {
    const fetchMock = vi.fn()
    expect(
      await redeemMagicLink("", fetchMock as unknown as typeof fetch),
    ).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
