import { concat, u32be, utf8 } from "./encoding"

/**
 * Keeps the secret key on this device, encrypted under a non-extractable
 * AES-GCM key that was generated here and cannot be exported. Never in
 * localStorage or a cookie; cleared on sign-out.
 *
 * The environment is passed in so the same code runs in the browser and in
 * Vitest (fake-indexeddb + Node's webcrypto).
 */
export type DeviceEnv = {
  indexedDB: IDBFactory
  subtle: SubtleCrypto
  getRandomValues: (a: Uint8Array<ArrayBuffer>) => Uint8Array<ArrayBuffer>
}

export type StoredKey = { secretKey: Uint8Array; epoch: number }

export type DeviceStore = {
  save(userId: string, epoch: number, secretKey: Uint8Array): Promise<void>
  load(userId: string): Promise<StoredKey | null>
  /** One user, or everything on this device when no id is given. */
  clear(userId?: string): Promise<void>
}

const DB_NAME = "honne-device"
const KEYS = "keys"
const VAULT = "vault"
const DEVICE_KEY_ID = "device"

type VaultRow = {
  userId: string
  epoch: number
  iv: Uint8Array
  ct: ArrayBuffer
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error)
  })
}

function aad(userId: string, epoch: number): Uint8Array<ArrayBuffer> {
  return concat(
    utf8("honne/device/v1"),
    new Uint8Array([0]),
    utf8(userId),
    u32be(epoch),
  ) as Uint8Array<ArrayBuffer>
}

export function createDeviceStore(env: DeviceEnv): DeviceStore {
  async function open(): Promise<IDBDatabase> {
    const req = env.indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => {
      req.result.createObjectStore(KEYS)
      req.result.createObjectStore(VAULT, { keyPath: "userId" })
    }
    return request(req)
  }

  async function deviceKey(
    db: IDBDatabase,
    create: boolean,
  ): Promise<CryptoKey | null> {
    const existing = (await request(
      db.transaction(KEYS, "readonly").objectStore(KEYS).get(DEVICE_KEY_ID),
    )) as CryptoKey | undefined
    if (existing) return existing
    if (!create) return null
    const key = await env.subtle.generateKey(
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    )
    const tx = db.transaction(KEYS, "readwrite")
    // add(), not put(): if two tabs race, the first key wins and both use it.
    tx.objectStore(KEYS).add(key, DEVICE_KEY_ID).onerror = (e) =>
      e.preventDefault()
    await done(tx)
    return (await request(
      db.transaction(KEYS, "readonly").objectStore(KEYS).get(DEVICE_KEY_ID),
    )) as CryptoKey
  }

  return {
    async save(userId, epoch, secretKey) {
      const db = await open()
      try {
        const key = (await deviceKey(db, true))!
        const iv = env.getRandomValues(new Uint8Array(12))
        const ct = await env.subtle.encrypt(
          { name: "AES-GCM", iv, additionalData: aad(userId, epoch) },
          key,
          secretKey as Uint8Array<ArrayBuffer>,
        )
        const tx = db.transaction(VAULT, "readwrite")
        tx.objectStore(VAULT).put({ userId, epoch, iv, ct } satisfies VaultRow)
        await done(tx)
      } finally {
        db.close()
      }
    },

    async load(userId) {
      const db = await open()
      try {
        const row = (await request(
          db.transaction(VAULT, "readonly").objectStore(VAULT).get(userId),
        )) as VaultRow | undefined
        if (!row) return null
        const key = await deviceKey(db, false)
        if (!key) return null
        try {
          const pt = await env.subtle.decrypt(
            {
              name: "AES-GCM",
              iv: row.iv as Uint8Array<ArrayBuffer>,
              additionalData: aad(userId, row.epoch),
            },
            key,
            row.ct,
          )
          return { secretKey: new Uint8Array(pt), epoch: row.epoch }
        } catch {
          return null
        }
      } finally {
        db.close()
      }
    },

    async clear(userId) {
      const db = await open()
      try {
        const tx = db.transaction([VAULT, KEYS], "readwrite")
        if (userId) tx.objectStore(VAULT).delete(userId)
        else {
          tx.objectStore(VAULT).clear()
          tx.objectStore(KEYS).clear()
        }
        await done(tx)
      } finally {
        db.close()
      }
    },
  }
}

export function browserDeviceStore(): DeviceStore {
  return createDeviceStore({
    indexedDB: window.indexedDB,
    subtle: window.crypto.subtle,
    getRandomValues: (a) => window.crypto.getRandomValues(a),
  })
}
