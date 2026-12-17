import { describe, expect, it } from "vitest"

import { fakeParams, paramsFor } from "./params"

describe("/api/auth/params", () => {
  const none = async () => null

  it("gives a stable fake salt for an unknown email", async () => {
    const a = await paramsFor("secret-1", "nobody@example.com", none)
    const b = await paramsFor("secret-1", "nobody@example.com", none)
    expect(a).toEqual(b)
    expect(a).toEqual(fakeParams("secret-1", "nobody@example.com"))
    expect(a.salt).toMatch(/^[A-Za-z0-9_-]{22}$/)
    expect(a.ops).toBe(3)
    expect(a.mem).toBe(65536)
  })

  it("differs per email and per server secret", async () => {
    const a = await paramsFor("secret-1", "a@example.com", none)
    const b = await paramsFor("secret-1", "b@example.com", none)
    const c = await paramsFor("secret-2", "a@example.com", none)
    expect(a.salt).not.toBe(b.salt)
    expect(a.salt).not.toBe(c.salt)
  })

  it("has the same shape as a real answer", async () => {
    const real = await paramsFor("secret-1", "me@example.com", async () => ({
      salt: new Uint8Array(16).fill(5),
      ops: 3,
      memKib: 65536,
    }))
    const fake = await paramsFor("secret-1", "nobody@example.com", none)
    expect(Object.keys(real)).toEqual(Object.keys(fake))
    expect(real.salt).toHaveLength(fake.salt.length)
  })
})
