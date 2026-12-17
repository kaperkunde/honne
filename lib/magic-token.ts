import { createHash, randomBytes } from "node:crypto"

/** Seven days, reusable inside the window. */
export const MAGIC_TTL_MS = 7 * 24 * 60 * 60 * 1000

/** 32 random bytes as base64url: the part after `#t=` in the emailed link. */
export function newMagicToken(): string {
  return randomBytes(32).toString("base64url")
}

/** What is stored: SHA-256 of the raw token bytes. The token itself never is. */
export function hashMagicToken(token: string): Buffer | null {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null
  return createHash("sha256").update(Buffer.from(token, "base64url")).digest()
}

export function magicUrl(siteUrl: string, answerId: string, token: string) {
  // The token sits in the fragment: browsers never send it to a server in a
  // request URL or a Referer, so it stays out of any access log.
  return `${siteUrl}/a/${encodeURIComponent(answerId)}#t=${token}`
}
