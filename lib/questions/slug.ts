import { randomBytes } from "node:crypto"

export const SLUG_RE = /^[A-Za-z0-9_-]{10}$/

/** 10 chars of base64url from 8 random bytes: 60 bits, hard to guess. */
export function newSlug(): string {
  return randomBytes(8).toString("base64url").slice(0, 10)
}
