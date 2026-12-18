import { concat, fromB64, fromUtf8, toB64, utf8 } from "./encoding"
import { PAD_BLOCK } from "./seal"
import { OpenError, type Sodium } from "./types"

/** First byte of every thread message; 0x01 is a sealed answer. */
export const THREAD_WIRE_VERSION = 0x02
/** Version byte + 24-byte nonce + 16-byte Poly1305 tag. */
export const THREAD_OVERHEAD = 1 + 24 + 16

/** Who wrote a message. It is part of what is authenticated, so the server cannot relabel one. */
export const THREAD_DIR = {
  /** The asker wrote it. */
  asker: 0x01,
  /** The answerer wrote it. */
  answerer: 0x02,
  /** The answerer's own copy of their answer, kept so they can read it back. */
  ownCopy: 0x03,
} as const
export type ThreadDir = (typeof THREAD_DIR)[keyof typeof THREAD_DIR]

// crypto_kdf contexts are exactly 8 bytes.
const CTX_LOOKUP = "hnnerlkp"
const CTX_KEY = "hnnerkey"
const CTX_MAIL = "hnnemail"

/** The link secret: 32 random bytes that only ever sit in the reply link's fragment. */
export function newReplySecret(sodium: Sodium): Uint8Array {
  return sodium.randombytes_buf(32)
}

export type ThreadKeys = {
  /** A bearer token for the thread. Sent in POST bodies only; the server keeps its hash. */
  lookup: Uint8Array
  /** SHA-256 of `lookup`: the only part the server stores. */
  lookupHash: Uint8Array
  /** The thread key. Never sent to the server on its own. */
  key: Uint8Array
}

/**
 * Splits the link secret into two independent values. The key goes to the
 * asker inside the sealed answer; the lookup token stays with the answerer.
 * The asker therefore cannot act as the answerer at the server, and neither
 * value gives the secret back.
 */
export function deriveThread(sodium: Sodium, secret: Uint8Array): ThreadKeys {
  const lookup = sodium.crypto_kdf_derive_from_key(32, 1, CTX_LOOKUP, secret)
  const key = sodium.crypto_kdf_derive_from_key(32, 2, CTX_KEY, secret)
  return { lookup, lookupHash: sodium.crypto_hash_sha256(lookup), key }
}

/** The private reply link. The secret is in the fragment, so no request URL or Referer holds it. */
export function replyUrl(origin: string, secret: Uint8Array): string {
  return `${origin}/r#k=${toB64(secret)}`
}

/** The secret from a link's fragment, or null. Same shape as `tokenFromHash` for magic links. */
export function secretFromHash(hash: string): Uint8Array | null {
  const m = /^#(?:.*&)?k=([A-Za-z0-9_-]{43})(?:&.*)?$/.exec(hash)
  if (!m) return null
  try {
    const bytes = fromB64(m[1])
    return bytes.length === 32 ? bytes : null
  } catch {
    return null
  }
}

/**
 * Binds an emailed reply to the address the answerer typed. `mailKey` comes
 * from the thread key, so only the two parties can make it; the server keeps
 * only `mailTag(...)`, which it cannot test against a guessed address without
 * the key. The asker hands the key over together with the address at the one
 * moment it sends mail.
 */
export function deriveMailKey(sodium: Sodium, key: Uint8Array): Uint8Array {
  return sodium.crypto_kdf_derive_from_key(32, 3, CTX_MAIL, key)
}

export function mailTag(
  sodium: Sodium,
  mailKey: Uint8Array,
  email: string,
): Uint8Array {
  return sodium.crypto_hash_sha256(
    concat(mailKey, utf8(email.trim().toLowerCase())),
  )
}

/** What is stored when the answerer left no address: looks the same, matches nothing. */
export function dummyMailTag(sodium: Sodium): Uint8Array {
  return sodium.randombytes_buf(32)
}

function aad(dir: ThreadDir): Uint8Array {
  return concat(utf8("honne/reply/v1"), new Uint8Array([0x00, dir]))
}

/** pad to 512, then XChaCha20-Poly1305 under the thread key with a fresh random nonce. */
export function sealThreadMessage(
  sodium: Sodium,
  key: Uint8Array,
  dir: ThreadDir,
  text: string,
): Uint8Array {
  const padded = sodium.pad(utf8(JSON.stringify({ v: 1, text })), PAD_BLOCK)
  const nonce = sodium.randombytes_buf(
    sodium.crypto_aead_xchacha20poly1305_ietf_NPUBBYTES,
  )
  const sealed = sodium.crypto_aead_xchacha20poly1305_ietf_encrypt(
    padded,
    aad(dir),
    null,
    nonce,
    key,
  )
  return concat(new Uint8Array([THREAD_WIRE_VERSION]), nonce, sealed)
}

/** Opens a thread message written in direction `dir`. Throws OpenError for anything else. */
export function openThreadMessage(
  sodium: Sodium,
  key: Uint8Array,
  dir: ThreadDir,
  wire: Uint8Array,
): string {
  const nonceLen = sodium.crypto_aead_xchacha20poly1305_ietf_NPUBBYTES
  if (wire.length < THREAD_OVERHEAD || wire[0] !== THREAD_WIRE_VERSION) {
    throw new OpenError("Unknown message format.")
  }
  let parsed: unknown
  try {
    const padded = sodium.crypto_aead_xchacha20poly1305_ietf_decrypt(
      null,
      wire.subarray(1 + nonceLen),
      aad(dir),
      wire.subarray(1, 1 + nonceLen),
      key,
    )
    parsed = JSON.parse(fromUtf8(sodium.unpad(padded, PAD_BLOCK)))
  } catch {
    throw new OpenError("This message cannot be opened.")
  }
  const p = parsed as { v?: unknown; text?: unknown } | null
  if (!p || p.v !== 1 || typeof p.text !== "string") {
    throw new OpenError("This message cannot be opened.")
  }
  return p.text
}
