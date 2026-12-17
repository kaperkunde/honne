import {
  browserDeviceStore,
  loadSodium,
  open as openSealed,
  openAnswer as openSealedAnswer,
  assertKdfCost,
  recordFromWire,
  sealTo,
  unlockKeyRecord,
  type AnswerPayload,
  type KeyRecord,
  type KeyRecordWire,
} from "@/lib/crypto"

export type VaultStatus = "locked" | "unlocked"

export type VaultSnapshot = {
  status: VaultStatus
  /** False until the first check of this device's stored key has finished. */
  ready: boolean
}

type Keys = {
  publicKey: Uint8Array
  secretKey: Uint8Array
  userId: string
  epoch: number
}

/**
 * The one vault of this page. Holds the secret key in memory while unlocked
 * and, between visits, in the device store (IndexedDB, under a
 * non-extractable key). A plain object with subscribe/getSnapshot so React
 * reads it with useSyncExternalStore.
 */
export class Vault {
  private keys: Keys | null = null
  private snapshot: VaultSnapshot = { status: "locked", ready: false }
  private listeners = new Set<() => void>()
  private starting: Promise<void> | null = null

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }
  getSnapshot = () => this.snapshot
  getServerSnapshot = (): VaultSnapshot => ({ status: "locked", ready: false })

  private set(status: VaultStatus, ready = true) {
    this.snapshot = { status, ready }
    this.listeners.forEach((l) => l())
  }

  private async fetchKey(): Promise<{
    userId: string
    record: KeyRecord
  } | null> {
    const res = await fetch("/api/account/key", { credentials: "same-origin" })
    if (res.status === 401) return null
    if (!res.ok) throw new Error("Could not load your key.")
    const body = (await res.json()) as KeyRecordWire & { userId: string }
    const record = recordFromWire(body)
    assertKdfCost({ ops: record.kdfOps, memKib: record.kdfMemKib })
    return { userId: body.userId, record }
  }

  /** Looks for a key already stored on this device. Safe to call repeatedly. */
  start(): Promise<void> {
    this.starting ??= (async () => {
      try {
        const current = await this.fetchKey()
        if (!current) return this.set("locked")
        const stored = await browserDeviceStore().load(current.userId)
        if (!stored || stored.epoch !== current.record.epoch)
          return this.set("locked")
        const sodium = await loadSodium()
        const pk = sodium.crypto_scalarmult_base(stored.secretKey)
        if (!sodium.memcmp(pk, current.record.publicKey))
          return this.set("locked")
        this.keys = {
          publicKey: current.record.publicKey,
          secretKey: stored.secretKey,
          userId: current.userId,
          epoch: current.record.epoch,
        }
        this.set("unlocked")
      } catch {
        this.set("locked")
      }
    })()
    return this.starting
  }

  /**
   * Derives the keys from the password, opens the secret key (a failed open
   * means a wrong password, checked here with no server round trip), stores it
   * on this device and lifts the limits of a magic-link session.
   * Throws WrongPasswordError for a wrong password.
   */
  async unlock(password: string): Promise<void> {
    const current = await this.fetchKey()
    if (!current) throw new Error("You are not signed in.")
    const sodium = await loadSodium()
    // Argon2id at 64 MiB: about a second on a phone, on this thread.
    const { authKey, secretKey } = unlockKeyRecord(sodium, {
      password,
      userId: current.userId,
      record: current.record,
    })
    const res = await fetch("/api/session/elevate", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ authKey }),
    })
    if (!res.ok) throw new Error("The server did not accept the password.")
    await browserDeviceStore().save(
      current.userId,
      current.record.epoch,
      secretKey,
    )
    this.keys = {
      publicKey: current.record.publicKey,
      secretKey,
      userId: current.userId,
      epoch: current.record.epoch,
    }
    this.set("unlocked")
  }

  /** Takes a secret key the caller has already opened (sign-up, sign-in) and stores it here. */
  async adopt(
    userId: string,
    epoch: number,
    publicKey: Uint8Array,
    secretKey: Uint8Array,
  ): Promise<void> {
    await browserDeviceStore().save(userId, epoch, secretKey)
    this.keys = { publicKey, secretKey, userId, epoch }
    this.set("unlocked")
  }

  private need(): Keys {
    if (!this.keys) throw new Error("The vault is locked.")
    return this.keys
  }

  /** Opens one sealed message and returns its bytes (unpadded). */
  async open(ciphertext: Uint8Array): Promise<Uint8Array> {
    const k = this.need()
    return openSealed(await loadSodium(), ciphertext, k)
  }

  /** Opens an answer and checks it belongs to `questionId`. */
  async openAnswer(
    ciphertext: Uint8Array,
    questionId: string,
  ): Promise<AnswerPayload> {
    const k = this.need()
    return openSealedAnswer(await loadSodium(), ciphertext, k, questionId)
  }

  /** Seals bytes to your own public key (the word filter, say). Padded like an answer. */
  async sealToSelf(bytes: Uint8Array): Promise<Uint8Array> {
    const k = this.need()
    return sealTo(await loadSodium(), bytes, k.publicKey)
  }

  /** Forgets the key here and on this device (sign-out, "lock now"). */
  async lock(): Promise<void> {
    const userId = this.keys?.userId
    if (this.keys) (await loadSodium()).memzero(this.keys.secretKey)
    this.keys = null
    try {
      if (userId) await browserDeviceStore().clear(userId)
      else await browserDeviceStore().clear()
    } finally {
      this.set("locked")
    }
  }
}

let shared: Vault | undefined
export function getVault(): Vault {
  shared ??= new Vault()
  return shared
}
