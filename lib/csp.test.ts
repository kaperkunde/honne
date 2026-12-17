import { describe, expect, it } from "vitest"

import { buildCsp } from "./csp"

describe("CSP", () => {
  const csp = buildCsp("abc123")
  it("matches the plan", () => {
    for (const part of [
      "default-src 'self'",
      "script-src 'self' 'nonce-abc123' 'wasm-unsafe-eval'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:",
      "connect-src 'self'",
      "frame-ancestors 'none'",
      "base-uri 'none'",
      "form-action 'self'",
    ]) {
      expect(csp).toContain(part)
    }
  })
  it("names no other host", () => {
    expect(csp).not.toMatch(/https?:/)
    expect(csp).not.toContain("*")
    expect(csp).not.toMatch(/(?<!wasm-)unsafe-eval/)
  })
})
