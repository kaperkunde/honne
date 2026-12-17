import "fake-indexeddb/auto"
import { webcrypto } from "node:crypto"

import { describe, expect, it } from "vitest"

import { createDeviceStore } from "./device-store"

const env = () => ({
  indexedDB: globalThis.indexedDB,
  subtle: webcrypto.subtle as SubtleCrypto,
  getRandomValues: (a: Uint8Array<ArrayBuffer>) => webcrypto.getRandomValues(a),
})

describe("device store", () => {
  it("stores the secret key and gives it back", async () => {
    const store = createDeviceStore(env())
    const sk = new Uint8Array(32).map((_, i) => i * 3)
    expect(await store.load("u1")).toBeNull()
    await store.save("u1", 2, sk)
    const got = await store.load("u1")
    expect(got?.epoch).toBe(2)
    expect(Array.from(got!.secretKey)).toEqual(Array.from(sk))
  })

  it("never writes the plain key into IndexedDB", async () => {
    const store = createDeviceStore(env())
    const sk = new Uint8Array(32).fill(0xab)
    await store.save("u2", 1, sk)
    const db = await new Promise<IDBDatabase>((res, rej) => {
      const r = indexedDB.open("honne-device", 1)
      r.onsuccess = () => res(r.result)
      r.onerror = () => rej(r.error)
    })
    const row = await new Promise<{ ct: ArrayBuffer }>((res) => {
      db.transaction("vault").objectStore("vault").get("u2").onsuccess = (e) =>
        res((e.target as IDBRequest).result)
    })
    expect(Array.from(new Uint8Array(row.ct)).join(",")).not.toContain(
      "171,171,171,171",
    )
    const key = await new Promise<CryptoKey>((res) => {
      db.transaction("keys").objectStore("keys").get("device").onsuccess = (
        e,
      ) => res((e.target as IDBRequest).result)
    })
    expect(key.extractable).toBe(false)
    db.close()
  })

  it("clears one user or all", async () => {
    const store = createDeviceStore(env())
    await store.save("a", 1, new Uint8Array(32).fill(1))
    await store.save("b", 1, new Uint8Array(32).fill(2))
    await store.clear("a")
    expect(await store.load("a")).toBeNull()
    expect(await store.load("b")).not.toBeNull()
    await store.clear()
    expect(await store.load("b")).toBeNull()
  })
})
