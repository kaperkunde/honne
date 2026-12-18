import { beforeAll, describe, expect, it } from "vitest"

import {
  OpenError,
  THREAD_DIR,
  THREAD_OVERHEAD,
  THREAD_WIRE_VERSION,
  deriveMailKey,
  deriveThread,
  dummyMailTag,
  mailTag,
  loadSodium,
  newReplySecret,
  openThreadMessage,
  replyUrl,
  sealThreadMessage,
  secretFromHash,
  toB64,
  type Sodium,
} from "."

let sodium: Sodium
beforeAll(async () => {
  sodium = await loadSodium()
})

describe("reply link secret", () => {
  it("derives the same values from the same secret, and they all differ", () => {
    const s = newReplySecret(sodium)
    const a = deriveThread(sodium, s)
    const b = deriveThread(sodium, s)
    expect(sodium.to_hex(a.lookup)).toBe(sodium.to_hex(b.lookup))
    expect(sodium.to_hex(a.key)).toBe(sodium.to_hex(b.key))
    const hexes = [s, a.lookup, a.key].map((x) => sodium.to_hex(x))
    expect(new Set(hexes).size).toBe(3)
    expect(deriveThread(sodium, newReplySecret(sodium)).key).not.toEqual(a.key)
  })

  it("stores the SHA-256 of the lookup token", () => {
    const t = deriveThread(sodium, newReplySecret(sodium))
    expect(t.lookupHash).toHaveLength(32)
    expect(sodium.to_hex(t.lookupHash)).toBe(
      sodium.to_hex(sodium.crypto_hash_sha256(t.lookup)),
    )
  })

  it("puts the secret in the fragment, 43 characters", () => {
    const s = newReplySecret(sodium)
    const url = replyUrl("https://honne.example", s)
    expect(url).toMatch(/^https:\/\/honne\.example\/r#k=[A-Za-z0-9_-]{43}$/)
    expect(secretFromHash(new URL(url).hash)).toEqual(s)
  })

  it("reads the secret from the fragment only", () => {
    const k = toB64(newReplySecret(sodium))
    expect(secretFromHash(`#k=${k}`)).not.toBeNull()
    expect(secretFromHash(`#x=1&k=${k}`)).not.toBeNull()
    expect(secretFromHash(`#k=${k}&x=1`)).not.toBeNull()
    expect(secretFromHash("")).toBeNull()
    expect(secretFromHash("#k=short")).toBeNull()
    expect(secretFromHash(`#k=${k}x`)).toBeNull()
    expect(secretFromHash(`#t=${k}`)).toBeNull()
  })
})

describe("thread messages", () => {
  const key = () => deriveThread(sodium, newReplySecret(sodium)).key

  it("round-trips in each direction", () => {
    const k = key()
    for (const dir of Object.values(THREAD_DIR)) {
      const wire = sealThreadMessage(sodium, k, dir, "Thank you, 日本語 ok?")
      expect(wire[0]).toBe(THREAD_WIRE_VERSION)
      expect(openThreadMessage(sodium, k, dir, wire)).toBe(
        "Thank you, 日本語 ok?",
      )
    }
  })

  it("does not open as another direction, with another key, or after tampering", () => {
    const k = key()
    const wire = sealThreadMessage(sodium, k, THREAD_DIR.asker, "hello")
    expect(() =>
      openThreadMessage(sodium, k, THREAD_DIR.answerer, wire),
    ).toThrow(OpenError)
    expect(() =>
      openThreadMessage(sodium, k, THREAD_DIR.ownCopy, wire),
    ).toThrow(OpenError)
    expect(() =>
      openThreadMessage(sodium, key(), THREAD_DIR.asker, wire),
    ).toThrow(OpenError)
    const flipped = wire.slice()
    flipped[wire.length - 5] ^= 1
    expect(() =>
      openThreadMessage(sodium, k, THREAD_DIR.asker, flipped),
    ).toThrow(OpenError)
    const version = wire.slice()
    version[0] = 0x01
    expect(() =>
      openThreadMessage(sodium, k, THREAD_DIR.asker, version),
    ).toThrow(OpenError)
    expect(() =>
      openThreadMessage(sodium, k, THREAD_DIR.asker, new Uint8Array(3)),
    ).toThrow(OpenError)
  })

  it("pads to steps of 512 bytes and uses a fresh nonce", () => {
    const k = key()
    for (const text of ["a", "x".repeat(600), "y".repeat(2000)]) {
      const wire = sealThreadMessage(sodium, k, THREAD_DIR.asker, text)
      expect((wire.length - THREAD_OVERHEAD) % 512).toBe(0)
      expect(wire.length).toBeGreaterThanOrEqual(THREAD_OVERHEAD + 512)
    }
    const one = sealThreadMessage(sodium, k, THREAD_DIR.asker, "same")
    const two = sealThreadMessage(sodium, k, THREAD_DIR.asker, "same")
    expect(toB64(one)).not.toBe(toB64(two))
  })
})

describe("mail tag", () => {
  it("matches only the address it was made for, ignoring case and spaces", () => {
    const { key } = deriveThread(sodium, newReplySecret(sodium))
    const m = deriveMailKey(sodium, key)
    expect(m).toHaveLength(32)
    expect(sodium.to_hex(m)).not.toBe(sodium.to_hex(key))
    const tag = mailTag(sodium, m, "Maya@Example.com")
    expect(sodium.to_hex(mailTag(sodium, m, " maya@example.com "))).toBe(
      sodium.to_hex(tag),
    )
    expect(sodium.to_hex(mailTag(sodium, m, "victim@example.com"))).not.toBe(
      sodium.to_hex(tag),
    )
    const other = deriveMailKey(
      sodium,
      deriveThread(sodium, newReplySecret(sodium)).key,
    )
    expect(sodium.to_hex(mailTag(sodium, other, "maya@example.com"))).not.toBe(
      sodium.to_hex(tag),
    )
    expect(dummyMailTag(sodium)).toHaveLength(32)
  })
})
