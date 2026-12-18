import { createHash, timingSafeEqual } from "node:crypto"

import { fromB64 } from "@/lib/crypto/encoding"
import { THREAD_OVERHEAD, THREAD_WIRE_VERSION } from "@/lib/crypto/thread"
import { PAD_BLOCK } from "@/lib/crypto/seal"
import { CAPS } from "@/lib/limits"

/**
 * What the server stores for the lookup: SHA-256 of the 32 raw bytes of the
 * 43-character base64url token, or null when the token is malformed. Same
 * shape as `hashMagicToken`; the token itself is never stored or logged.
 */
export function hashLookup(token: unknown): Buffer | null {
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token))
    return null
  return createHash("sha256").update(Buffer.from(token, "base64url")).digest()
}

/**
 * A thread ciphertext (a message, or the answerer's own copy) off the wire:
 * version byte 0x02, at least one padded block, within the cap. The server
 * cannot open it, so size and version are all it can check.
 */
export function parseThreadCiphertext(value: unknown): Uint8Array | null {
  const max = CAPS.threadCipherBytes
  if (typeof value !== "string" || value.length > Math.ceil((max * 4) / 3) + 4)
    return null
  let bytes: Uint8Array
  try {
    bytes = fromB64(value)
  } catch {
    return null
  }
  if (bytes.length < THREAD_OVERHEAD + PAD_BLOCK || bytes.length > max)
    return null
  // Always whole padding blocks: a client that does not pad is not ours.
  if ((bytes.length - THREAD_OVERHEAD) % PAD_BLOCK !== 0) return null
  if (bytes[0] !== THREAD_WIRE_VERSION) return null
  return bytes
}

/** A plain-text copy for an email: non-empty and within the answer cap. */
export function parseMailText(value: unknown): string | null {
  return typeof value === "string" &&
    value.trim() !== "" &&
    value.length <= CAPS.answerText
    ? value
    : null
}

/** True when `to` is the address the thread's mail tag was made for. Constant time. */
export function mailTagMatches(
  tag: Uint8Array,
  mailKey: unknown,
  to: string,
): boolean {
  if (typeof mailKey !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(mailKey))
    return false
  const expected = createHash("sha256")
    .update(Buffer.from(mailKey, "base64url"))
    .update(to.trim().toLowerCase())
    .digest()
  return timingSafeEqual(expected, Buffer.from(tag))
}

export type ThreadState = "open" | "closed" | "ended" | "paused" | "unreadable"

/**
 * The state of a thread for the answerer, from the stored rows. Order
 * matters: a reset password makes the thread unreadable whatever else is true;
 * ended beats closed; a paused question (or an unverified owner) only blocks
 * new follow-ups.
 */
export function threadState(input: {
  answerKeyEpoch: number
  userKeyEpoch: number
  endedBySender: boolean
  closedAt: Date | null
  questionLive: boolean
  ownerVerified: boolean
}): ThreadState {
  if (input.answerKeyEpoch !== input.userKeyEpoch) return "unreadable"
  if (input.endedBySender) return "ended"
  if (input.closedAt) return "closed"
  if (!input.questionLive || !input.ownerVerified) return "paused"
  return "open"
}
