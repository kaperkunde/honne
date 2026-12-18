import { beforeAll, describe, expect, it } from "vitest"

import {
  KDF_DEFAULTS,
  OpenError,
  PAD_BLOCK,
  WrongPasswordError,
  changePasswordKeys,
  createKeyBundle,
  deriveKeys,
  assertKdfCost,
  deriveMaster,
  fromB64,
  loadSodium,
  open,
  openAnswer,
  recordFromWire,
  recordToWire,
  sealAnswer,
  sealTo,
  splitMaster,
  toB64,
  unlockKeyRecord,
  unwrapSecretKey,
  type KdfParams,
  type Sodium,
} from "."

// Cheap parameters so the suite is fast; one test below uses the real ones.
const FAST: KdfParams = { ops: 2, memKib: 8192 }
const SALT = new Uint8Array(16).map((_, i) => i)
const PASSWORD = "correct horse battery staple"

let sodium: Sodium
beforeAll(async () => {
  sodium = await loadSodium()
})

describe("key derivation", () => {
  it("matches the fixed test vectors", () => {
    const master = deriveMaster(sodium, PASSWORD, SALT, FAST)
    expect(sodium.to_hex(master)).toBe(
      "a891dd91a3d123add6ea78ceedcc94a7f1dc1e4ca480e57e6f240a113662ea2f",
    )
    const { authKey, kek } = splitMaster(sodium, master)
    expect(authKey).toBe("bf1usn136RbF6iFKzWWjlaJQz0SO-HEC9knVsgZVLUs")
    expect(sodium.to_hex(kek)).toBe(
      "02a125dcb847435eb5ea3625a75f13be9c96aa82b8b5e9d7dff6c5e7ac66ab4a",
    )
  })

  it("gives the same keys for the same password and salt", () => {
    const a = deriveKeys(sodium, PASSWORD, SALT, FAST)
    const b = deriveKeys(sodium, PASSWORD, SALT, FAST)
    expect(a.authKey).toBe(b.authKey)
    expect(sodium.to_hex(a.kek)).toBe(sodium.to_hex(b.kek))
  })

  it("gives other keys for another salt or another password", () => {
    const base = deriveKeys(sodium, PASSWORD, SALT, FAST)
    const salt2 = new Uint8Array(SALT)
    salt2[0] ^= 1
    expect(deriveKeys(sodium, PASSWORD, salt2, FAST).authKey).not.toBe(
      base.authKey,
    )
    expect(deriveKeys(sodium, PASSWORD + "!", SALT, FAST).authKey).not.toBe(
      base.authKey,
    )
  })

  it("keeps authKey and kek apart", () => {
    const { authKey, kek } = deriveKeys(sodium, PASSWORD, SALT, FAST)
    expect(sodium.to_hex(fromB64(authKey))).not.toBe(sodium.to_hex(kek))
    expect(authKey).toMatch(/^[A-Za-z0-9_-]{43}$/)
  })

  it("normalises the password (NFKC)", () => {
    const a = deriveKeys(sodium, "Ａ\u0301bc 12345678", SALT, FAST)
    const b = deriveKeys(sodium, "Ábc 12345678", SALT, FAST)
    expect(a.authKey).toBe(b.authKey)
  })

  it("runs with the production parameters", () => {
    expect(KDF_DEFAULTS).toEqual({ ops: 3, memKib: 65536 })
    const { authKey } = deriveKeys(sodium, PASSWORD, SALT, KDF_DEFAULTS)
    expect(authKey).toHaveLength(43)
  }, 30_000)
})

describe("wrapping the secret key", () => {
  const userId = "user-aaaaaaaaaaaaaaaaaaaa"

  it("unwraps with the right password", () => {
    const bundle = createKeyBundle(sodium, {
      password: PASSWORD,
      userId,
      epoch: 1,
      params: FAST,
    })
    const { authKey, secretKey } = unlockKeyRecord(sodium, {
      password: PASSWORD,
      userId,
      record: bundle.record,
    })
    expect(authKey).toBe(bundle.authKey)
    expect(sodium.to_hex(secretKey)).toBe(sodium.to_hex(bundle.secretKey))
  })

  it("fails to unwrap with a wrong password", () => {
    const bundle = createKeyBundle(sodium, {
      password: PASSWORD,
      userId,
      epoch: 1,
      params: FAST,
    })
    expect(() =>
      unlockKeyRecord(sodium, {
        password: "wrong wrong wrong",
        userId,
        record: bundle.record,
      }),
    ).toThrow(WrongPasswordError)
  })

  it("is bound to the user, the epoch and the public key", () => {
    const bundle = createKeyBundle(sodium, {
      password: PASSWORD,
      userId,
      epoch: 1,
      params: FAST,
    })
    const { kek } = deriveKeys(sodium, PASSWORD, bundle.record.kdfSalt, FAST)
    const ok = { kek, record: bundle.record, userId }
    expect(() => unwrapSecretKey(sodium, ok)).not.toThrow()
    expect(() =>
      unwrapSecretKey(sodium, { ...ok, userId: "someone-else" }),
    ).toThrow(WrongPasswordError)
    expect(() =>
      unwrapSecretKey(sodium, {
        ...ok,
        record: { ...bundle.record, epoch: 2 },
      }),
    ).toThrow(WrongPasswordError)
    const other = sodium.crypto_box_keypair().publicKey
    expect(() =>
      unwrapSecretKey(sodium, {
        ...ok,
        record: { ...bundle.record, publicKey: other },
      }),
    ).toThrow(WrongPasswordError)
  })

  it("round-trips through the JSON wire form", () => {
    const bundle = createKeyBundle(sodium, {
      password: PASSWORD,
      userId,
      epoch: 3,
      params: FAST,
    })
    const again = recordFromWire(
      JSON.parse(JSON.stringify(recordToWire(bundle.record))),
    )
    expect(toB64(again.publicKey)).toBe(toB64(bundle.record.publicKey))
    expect(() =>
      unlockKeyRecord(sodium, { password: PASSWORD, userId, record: again }),
    ).not.toThrow()
  })
})

describe("seal and open", () => {
  const keys = () => {
    const { publicKey, privateKey } = sodium.crypto_box_keypair()
    return { publicKey, secretKey: privateKey }
  }

  it("round-trips", () => {
    const k = keys()
    const message = new TextEncoder().encode(
      "Say it the way you would to a friend. 本音",
    )
    const wire = sealTo(sodium, message, k.publicKey)
    expect(wire[0]).toBe(1)
    expect(new TextDecoder().decode(open(sodium, wire, k))).toBe(
      "Say it the way you would to a friend. 本音",
    )
  })

  it("pads the plaintext to a multiple of 512 bytes", () => {
    const k = keys()
    for (const n of [0, 1, 100, 511, 512, 513, 1500, 4000]) {
      const wire = sealTo(sodium, new Uint8Array(n).fill(7), k.publicKey)
      const padded = wire.length - 1 - sodium.crypto_box_SEALBYTES
      expect(padded % PAD_BLOCK).toBe(0)
      expect(padded).toBeGreaterThan(n)
    }
    // Two different short answers look the same size.
    expect(sealTo(sodium, new Uint8Array(5), k.publicKey).length).toBe(
      sealTo(sodium, new Uint8Array(400), k.publicKey).length,
    )
  })

  it("cannot be opened with another key, and tampering is caught", () => {
    const a = keys()
    const b = keys()
    const wire = sealTo(sodium, new Uint8Array([1, 2, 3]), a.publicKey)
    expect(() => open(sodium, wire, b)).toThrow(OpenError)
    const bad = new Uint8Array(wire)
    bad[bad.length - 1] ^= 1
    expect(() => open(sodium, bad, a)).toThrow(OpenError)
    expect(() =>
      open(sodium, new Uint8Array([2, ...wire.subarray(1)]), a),
    ).toThrow(OpenError)
  })

  it("uses a fresh ephemeral key each time", () => {
    const k = keys()
    const m = new Uint8Array([9])
    expect(toB64(sealTo(sodium, m, k.publicKey))).not.toBe(
      toB64(sealTo(sodium, m, k.publicKey)),
    )
  })

  it("checks that an answer belongs to its question", () => {
    const k = keys()
    const wire = sealAnswer(
      sodium,
      { q: "question-1", text: "hello", name: "Maya" },
      k.publicKey,
    )
    expect(openAnswer(sodium, wire, k, "question-1")).toEqual({
      v: 1,
      q: "question-1",
      text: "hello",
      name: "Maya",
    })
    expect(() => openAnswer(sodium, wire, k, "question-2")).toThrow(OpenError)
  })
})

describe("password change and reset", () => {
  const userId = "user-bbbbbbbbbbbbbbbbbbbb"

  it("a password change keeps the secret key, so old answers stay readable", () => {
    const first = createKeyBundle(sodium, {
      password: PASSWORD,
      userId,
      epoch: 1,
      params: FAST,
    })
    const answer = sealAnswer(
      sodium,
      { q: "q1", text: "old answer" },
      first.record.publicKey,
    )

    const changed = changePasswordKeys(sodium, {
      oldPassword: PASSWORD,
      newPassword: "a brand new password 123",
      userId,
      record: first.record,
      params: FAST,
    })
    expect(changed.oldAuthKey).toBe(first.authKey)
    expect(changed.newAuthKey).not.toBe(first.authKey)
    expect(changed.record.epoch).toBe(1)
    expect(toB64(changed.record.publicKey)).toBe(toB64(first.record.publicKey))
    expect(toB64(changed.record.kdfSalt)).not.toBe(toB64(first.record.kdfSalt))

    const { secretKey } = unlockKeyRecord(sodium, {
      password: "a brand new password 123",
      userId,
      record: changed.record,
    })
    expect(sodium.to_hex(secretKey)).toBe(sodium.to_hex(first.secretKey))
    expect(
      openAnswer(
        sodium,
        answer,
        { publicKey: changed.record.publicKey, secretKey },
        "q1",
      ).text,
    ).toBe("old answer")
    // The old password no longer opens the new wrapping.
    expect(() =>
      unlockKeyRecord(sodium, {
        password: PASSWORD,
        userId,
        record: changed.record,
      }),
    ).toThrow(WrongPasswordError)
  })

  it("refuses a password change when the old password is wrong", () => {
    const first = createKeyBundle(sodium, {
      password: PASSWORD,
      userId,
      epoch: 1,
      params: FAST,
    })
    expect(() =>
      changePasswordKeys(sodium, {
        oldPassword: "not the password",
        newPassword: "whatever whatever 1",
        userId,
        record: first.record,
      }),
    ).toThrow(WrongPasswordError)
  })

  it("a reset makes a new epoch and the old secret key cannot open new answers", () => {
    const first = createKeyBundle(sodium, {
      password: PASSWORD,
      userId,
      epoch: 1,
      params: FAST,
    })
    const second = createKeyBundle(sodium, {
      password: "fresh start password",
      userId,
      epoch: 2,
      params: FAST,
    })
    expect(second.record.epoch).toBe(2)
    expect(toB64(second.record.publicKey)).not.toBe(
      toB64(first.record.publicKey),
    )

    const fresh = sealAnswer(
      sodium,
      { q: "q1", text: "after the reset" },
      second.record.publicKey,
    )
    expect(() =>
      openAnswer(
        sodium,
        fresh,
        { publicKey: first.record.publicKey, secretKey: first.secretKey },
        "q1",
      ),
    ).toThrow(OpenError)
    expect(
      openAnswer(
        sodium,
        fresh,
        { publicKey: second.record.publicKey, secretKey: second.secretKey },
        "q1",
      ).text,
    ).toBe("after the reset")

    // The old wrapping does not open with the new password either.
    expect(() =>
      unlockKeyRecord(sodium, {
        password: "fresh start password",
        userId,
        record: first.record,
      }),
    ).toThrow(WrongPasswordError)
  })
})

describe("hardening", () => {
  it("openAnswer drops an email that could inject mailto parameters", async () => {
    const sodium = await loadSodium()
    const kp = sodium.crypto_box_keypair()
    const keys = { publicKey: kp.publicKey, secretKey: kp.privateKey }
    const mk = (email: string) =>
      openAnswer(
        sodium,
        sealAnswer(sodium, { q: "q1", text: "hi", email }, keys.publicKey),
        keys,
        "q1",
      )
    expect(mk("a@b.co").email).toBe("a@b.co")
    expect(mk("a@b.co?bcc=x@evil.test").email).toBeUndefined()
    expect(mk("a@b.co&body=x").email).toBeUndefined()
  })

  it("openAnswer keeps a well-formed reply key and drops a malformed one", async () => {
    const sodium = await loadSodium()
    const kp = sodium.crypto_box_keypair()
    const keys = { publicKey: kp.publicKey, secretKey: kp.privateKey }
    const open = (payload: Record<string, unknown>) =>
      openAnswer(
        sodium,
        sealTo(
          sodium,
          new TextEncoder().encode(
            JSON.stringify({ v: 1, q: "q1", text: "hi", ...payload }),
          ),
          keys.publicKey,
        ),
        keys,
        "q1",
      )
    const k = toB64(sodium.randombytes_buf(32))
    expect(open({ reply: { k } }).reply).toEqual({ k })
    expect(open({ reply: { k: "short" } }).reply).toBeUndefined()
    expect(open({ reply: { k: 5 } }).reply).toBeUndefined()
    expect(open({ reply: "x" }).reply).toBeUndefined()
    expect("reply" in open({})).toBe(false)
  })

  it("refuses a key derivation cost below the floor", () => {
    expect(() => assertKdfCost({ ops: 1, memKib: 8 })).toThrow(/below/)
    expect(() => assertKdfCost(KDF_DEFAULTS)).not.toThrow()
  })
})
