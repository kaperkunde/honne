import { fromB64 } from "@/lib/crypto/encoding"
import type { KeyRecord } from "@/lib/crypto/types"

/** Allowed Argon2id costs. Weaker than this is refused, so a client cannot store a cheap key. */
export const KDF_LIMITS = {
  minOps: 2,
  maxOps: 12,
  minMemKib: 19 * 1024,
  maxMemKib: 256 * 1024,
} as const

const B64 = /^[A-Za-z0-9_-]+$/

export function isAuthKey(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{43}$/.test(value)
}

export function isUserId(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{22}$/.test(value)
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function cleanEmail(value: unknown): string | null {
  if (typeof value !== "string") return null
  const email = value.trim().toLowerCase()
  return email.length <= 254 && EMAIL.test(email) ? email : null
}

function bytes(value: unknown, length: number): Uint8Array | null {
  if (typeof value !== "string" || value.length > 200 || !B64.test(value))
    return null
  try {
    const out = fromB64(value)
    return out.length === length ? out : null
  } catch {
    return null
  }
}

/** A key record from the wire, or null when any field is malformed. */
export function parseKeyRecord(value: unknown): KeyRecord | null {
  if (!value || typeof value !== "object") return null
  const v = value as Record<string, unknown>
  const publicKey = bytes(v.publicKey, 32)
  // 32-byte secret key + 16-byte Poly1305 tag
  const wrappedSecretKey = bytes(v.wrappedSecretKey, 48)
  const wrapNonce = bytes(v.wrapNonce, 24)
  const kdfSalt = bytes(v.kdfSalt, 16)
  const { epoch, kdfOps, kdfMemKib } = v
  if (!publicKey || !wrappedSecretKey || !wrapNonce || !kdfSalt) return null
  if (
    !Number.isInteger(epoch) ||
    (epoch as number) < 1 ||
    (epoch as number) > 10_000
  )
    return null
  if (
    !Number.isInteger(kdfOps) ||
    (kdfOps as number) < KDF_LIMITS.minOps ||
    (kdfOps as number) > KDF_LIMITS.maxOps
  )
    return null
  if (
    !Number.isInteger(kdfMemKib) ||
    (kdfMemKib as number) < KDF_LIMITS.minMemKib ||
    (kdfMemKib as number) > KDF_LIMITS.maxMemKib
  )
    return null
  return {
    epoch: epoch as number,
    publicKey,
    wrappedSecretKey,
    wrapNonce,
    kdfSalt,
    kdfOps: kdfOps as number,
    kdfMemKib: kdfMemKib as number,
  }
}

export function cleanName(value: unknown): string | null {
  if (value === undefined || value === null) return ""
  if (typeof value !== "string") return null
  const name = value.trim()
  return name.length <= 80 ? name : null
}
