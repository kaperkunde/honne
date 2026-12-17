import { beforeAll, describe, expect, it } from "vitest"

import {
  createKeyBundle,
  loadSodium,
  recordToWire,
  type Sodium,
} from "@/lib/crypto"

import { cleanEmail, isAuthKey, isUserId, parseKeyRecord } from "./validate"

let sodium: Sodium
beforeAll(async () => {
  sodium = await loadSodium()
})

const wire = () => {
  const b = createKeyBundle(sodium, {
    password: "correct horse battery staple",
    userId: "u".repeat(22),
    epoch: 1,
    params: { ops: 2, memKib: 19 * 1024 },
  })
  return recordToWire(b.record)
}

describe("input validation", () => {
  it("accepts a real key record", () => {
    const r = parseKeyRecord(wire())
    expect(r?.epoch).toBe(1)
    expect(r?.publicKey).toHaveLength(32)
    expect(r?.wrappedSecretKey).toHaveLength(48)
  })

  it("refuses malformed or weak records", () => {
    const w = wire()
    expect(parseKeyRecord({ ...w, publicKey: "AAAA" })).toBeNull()
    expect(parseKeyRecord({ ...w, kdfOps: 1 })).toBeNull()
    expect(parseKeyRecord({ ...w, kdfMemKib: 1024 })).toBeNull()
    expect(parseKeyRecord({ ...w, kdfMemKib: 10_000_000 })).toBeNull()
    expect(parseKeyRecord({ ...w, epoch: 0 })).toBeNull()
    expect(parseKeyRecord({ ...w, wrapNonce: "!!!" })).toBeNull()
    expect(parseKeyRecord(null)).toBeNull()
  })

  it("checks authKey, user id and email shapes", () => {
    expect(isAuthKey("bf1usn136RbF6iFKzWWjlaJQz0SO-HEC9knVsgZVLUs")).toBe(true)
    expect(isAuthKey("short")).toBe(false)
    expect(isUserId("u".repeat(22))).toBe(true)
    expect(isUserId("u".repeat(21))).toBe(false)
    expect(cleanEmail("  Kevin@Example.COM ")).toBe("kevin@example.com")
    expect(cleanEmail("nope")).toBeNull()
    expect(cleanEmail("a@b.c" + "x".repeat(260))).toBeNull()
  })
})
