import { describe, expect, it } from "vitest"

import { isAllowedAuthPath } from "./auth-paths"

describe("exposed Better Auth endpoints", () => {
  it("allows sign-in, sessions and passkeys", () => {
    expect(isAllowedAuthPath("POST", "/sign-in/email")).toBe(true)
    expect(isAllowedAuthPath("GET", "/get-session")).toBe(true)
    expect(isAllowedAuthPath("POST", "/passkey/verify-authentication")).toBe(
      true,
    )
    expect(isAllowedAuthPath("GET", "/verify-email")).toBe(true)
  })

  it("blocks the built-ins that would break the key model", () => {
    for (const p of [
      "/reset-password",
      "/change-password",
      "/set-password",
      "/sign-up/email",
      "/delete-user",
      "/change-email",
      "/honne/magic",
    ]) {
      expect(isAllowedAuthPath("POST", p)).toBe(false)
    }
    expect(isAllowedAuthPath("GET", "/reset-password/abc")).toBe(false)
    expect(isAllowedAuthPath("PUT", "/get-session")).toBe(false)
  })
})
