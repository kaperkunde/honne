import { concat, fromUtf8, utf8 } from "./encoding"
import { OpenError, type Sodium } from "./types"

/** Padding block: answer length leaks only in steps of this many bytes. */
export const PAD_BLOCK = 512
/** First byte of every sealed message on the wire. */
export const WIRE_VERSION = 0x01

/** pad to a multiple of 512, then crypto_box_seal to `publicKey` (ephemeral sender key). */
export function sealTo(
  sodium: Sodium,
  plaintext: Uint8Array,
  publicKey: Uint8Array,
): Uint8Array {
  const padded = sodium.pad(plaintext, PAD_BLOCK)
  const sealed = sodium.crypto_box_seal(padded, publicKey)
  return concat(new Uint8Array([WIRE_VERSION]), sealed)
}

export function open(
  sodium: Sodium,
  wire: Uint8Array,
  keys: { publicKey: Uint8Array; secretKey: Uint8Array },
): Uint8Array {
  if (
    wire.length < 1 + sodium.crypto_box_SEALBYTES ||
    wire[0] !== WIRE_VERSION
  ) {
    throw new OpenError("Unknown message format.")
  }
  try {
    const padded = sodium.crypto_box_seal_open(
      wire.subarray(1),
      keys.publicKey,
      keys.secretKey,
    )
    return sodium.unpad(padded, PAD_BLOCK)
  } catch {
    throw new OpenError()
  }
}

/** What an answer carries before sealing. */
export type AnswerPayload = {
  v: 1
  /** The question id: checked on opening, so the server cannot move an answer. */
  q: string
  text: string
  name?: string
  email?: string
  /** Present when the answerer allowed replies: the thread key, base64url (43 chars). */
  reply?: { k: string }
}

export function sealAnswer(
  sodium: Sodium,
  payload: Omit<AnswerPayload, "v">,
  publicKey: Uint8Array,
): Uint8Array {
  const body: AnswerPayload = { v: 1, ...payload }
  return sealTo(sodium, utf8(JSON.stringify(body)), publicKey)
}

/** Opens an answer and checks it belongs to `questionId`. */
/** An address that is safe to put in a mailto: link: no `?`, `&`, `%`, quotes, commas or spaces. */
export const SAFE_EMAIL = /^[A-Za-z0-9._+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/

export function openAnswer(
  sodium: Sodium,
  wire: Uint8Array,
  keys: { publicKey: Uint8Array; secretKey: Uint8Array },
  questionId: string,
): AnswerPayload {
  const raw = open(sodium, wire, keys)
  let parsed: unknown
  try {
    parsed = JSON.parse(fromUtf8(raw))
  } catch {
    throw new OpenError("The answer is not readable.")
  }
  const p = parsed as Partial<AnswerPayload> | null
  if (
    !p ||
    p.v !== 1 ||
    typeof p.q !== "string" ||
    typeof p.text !== "string"
  ) {
    throw new OpenError("The answer is not readable.")
  }
  if (p.q !== questionId) {
    throw new OpenError("This answer belongs to a different question.")
  }
  return {
    v: 1,
    q: p.q,
    text: p.text,
    ...(typeof p.name === "string" ? { name: p.name } : {}),
    // Only a plain address: it ends up in a mailto: link and in Reply-To.
    ...(typeof p.email === "string" && SAFE_EMAIL.test(p.email)
      ? { email: p.email }
      : {}),
    // Only a well-formed key: anything else is dropped, not guessed at.
    ...(typeof p.reply?.k === "string" && /^[A-Za-z0-9_-]{43}$/.test(p.reply.k)
      ? { reply: { k: p.reply.k } }
      : {}),
  }
}
