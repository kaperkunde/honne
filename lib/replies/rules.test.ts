import { createHash } from "node:crypto"

import { beforeAll, describe, expect, it } from "vitest"

import {
  THREAD_DIR,
  deriveMailKey,
  deriveThread,
  dummyMailTag,
  mailTag,
  loadSodium,
  newReplySecret,
  sealThreadMessage,
  toB64,
  type Sodium,
} from "@/lib/crypto"
import { CAPS } from "@/lib/limits"

import {
  hashLookup,
  mailTagMatches,
  parseMailText,
  parseThreadCiphertext,
  threadState,
} from "./rules"

let sodium: Sodium
beforeAll(async () => {
  sodium = await loadSodium()
})

describe("hashLookup", () => {
  it("is SHA-256 of the raw token bytes, and null for a malformed token", () => {
    const t = deriveThread(sodium, newReplySecret(sodium))
    const hash = hashLookup(toB64(t.lookup))!
    expect(Array.from(hash)).toEqual(Array.from(t.lookupHash))
    expect(hash.equals(createHash("sha256").update(t.lookup).digest())).toBe(
      true,
    )
    expect(hashLookup("short")).toBeNull()
    expect(hashLookup(`${toB64(t.lookup)}x`)).toBeNull()
    expect(hashLookup(42)).toBeNull()
    expect(hashLookup(undefined)).toBeNull()
  })
})

describe("parseThreadCiphertext", () => {
  it("accepts a real message and refuses wrong versions, sizes and encodings", () => {
    const k = deriveThread(sodium, newReplySecret(sodium)).key
    const wire = sealThreadMessage(sodium, k, THREAD_DIR.answerer, "hi")
    expect(parseThreadCiphertext(toB64(wire))).toEqual(wire)
    const v1 = wire.slice()
    v1[0] = 0x01
    expect(parseThreadCiphertext(toB64(v1))).toBeNull()
    expect(parseThreadCiphertext(toB64(wire.slice(0, 100)))).toBeNull()
    const huge = new Uint8Array(CAPS.threadCipherBytes + 1)
    huge[0] = 0x02
    expect(parseThreadCiphertext(toB64(huge))).toBeNull()
    const max = new Uint8Array(CAPS.threadCipherBytes)
    max[0] = 0x02
    expect(parseThreadCiphertext(toB64(max))).not.toBeNull()
    // Not a whole number of padding blocks.
    const ragged = new Uint8Array(41 + 512 + 7)
    ragged[0] = 0x02
    expect(parseThreadCiphertext(toB64(ragged))).toBeNull()
    expect(parseThreadCiphertext("not base64!")).toBeNull()
    expect(parseThreadCiphertext(5)).toBeNull()
  })
})

describe("mailTagMatches", () => {
  it("accepts the tagged address in any case and nothing else", () => {
    const { key } = deriveThread(sodium, newReplySecret(sodium))
    const m = deriveMailKey(sodium, key)
    const tag = mailTag(sodium, m, "maya@example.com")
    expect(mailTagMatches(tag, toB64(m), "MAYA@example.com ")).toBe(true)
    expect(mailTagMatches(tag, toB64(m), "victim@example.com")).toBe(false)
    expect(
      mailTagMatches(tag, toB64(new Uint8Array(32)), "maya@example.com"),
    ).toBe(false)
    expect(mailTagMatches(tag, "short", "maya@example.com")).toBe(false)
    expect(mailTagMatches(tag, undefined, "maya@example.com")).toBe(false)
    expect(
      mailTagMatches(dummyMailTag(sodium), toB64(m), "maya@example.com"),
    ).toBe(false)
  })
})

describe("parseMailText", () => {
  it("needs some text within the answer cap", () => {
    expect(parseMailText("hello")).toBe("hello")
    expect(parseMailText("   ")).toBeNull()
    expect(parseMailText("x".repeat(CAPS.answerText + 1))).toBeNull()
    expect(parseMailText(1)).toBeNull()
  })
})

describe("threadState", () => {
  const base = {
    answerKeyEpoch: 2,
    userKeyEpoch: 2,
    endedBySender: false,
    closedAt: null,
    questionLive: true,
    ownerVerified: true,
  }
  it("is open when nothing stops it", () => {
    expect(threadState(base)).toBe("open")
  })
  it("orders unreadable, ended, closed, paused", () => {
    const closedAt = new Date()
    expect(
      threadState({ ...base, answerKeyEpoch: 1, endedBySender: true }),
    ).toBe("unreadable")
    expect(
      threadState({
        ...base,
        endedBySender: true,
        closedAt,
        questionLive: false,
      }),
    ).toBe("ended")
    expect(threadState({ ...base, closedAt, questionLive: false })).toBe(
      "closed",
    )
    expect(threadState({ ...base, questionLive: false })).toBe("paused")
    expect(threadState({ ...base, ownerVerified: false })).toBe("paused")
  })
})
