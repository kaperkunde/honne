import { toB64, utf8 } from "./encoding"
import { KDF_DEFAULTS, type KdfParams, type Sodium } from "./types"

export const SALT_BYTES = 16

/** NFKC, so the same password typed on two keyboards derives the same key. */
export function normalizePassword(password: string): string {
  return password.normalize("NFKC")
}

export function newSalt(sodium: Sodium): Uint8Array {
  return sodium.randombytes_buf(SALT_BYTES)
}

/** master = Argon2id(password, salt), 32 bytes. */
export function deriveMaster(
  sodium: Sodium,
  password: string,
  salt: Uint8Array,
  params: KdfParams = KDF_DEFAULTS,
): Uint8Array {
  if (salt.length !== SALT_BYTES) throw new Error("The salt must be 16 bytes.")
  return sodium.crypto_pwhash(
    32,
    utf8(normalizePassword(password)),
    salt,
    params.ops,
    params.memKib * 1024,
    sodium.crypto_pwhash_ALG_ARGON2ID13,
  )
}

// crypto_kdf contexts are exactly 8 bytes.
const CTX_AUTH = "hnneauth"
const CTX_KEK = "hnne_kek"

export type SplitKeys = {
  /** Sent to the server as the Better Auth password (base64url). */
  authKey: string
  /** Never leaves the browser. */
  kek: Uint8Array
}

/** authKey = kdf(master, 1, "hnneauth"), kek = kdf(master, 2, "hnne_kek"). */
export function splitMaster(sodium: Sodium, master: Uint8Array): SplitKeys {
  const auth = sodium.crypto_kdf_derive_from_key(32, 1, CTX_AUTH, master)
  const kek = sodium.crypto_kdf_derive_from_key(32, 2, CTX_KEK, master)
  const authKey = toB64(auth)
  sodium.memzero(auth)
  return { authKey, kek }
}

export function deriveKeys(
  sodium: Sodium,
  password: string,
  salt: Uint8Array,
  params: KdfParams = KDF_DEFAULTS,
): SplitKeys {
  const master = deriveMaster(sodium, password, salt, params)
  try {
    return splitMaster(sodium, master)
  } finally {
    sodium.memzero(master)
  }
}

/** The cheapest Argon2id cost the client accepts from a server (matches the server's floor for stored keys). */
export const KDF_FLOOR = { ops: 2, memKib: 19 * 1024 } as const

/** Throws when a server hands out a cost below the floor: it could be fishing for a brute-forceable authKey. */
export function assertKdfCost(params: KdfParams): void {
  if (params.ops < KDF_FLOOR.ops || params.memKib < KDF_FLOOR.memKib)
    throw new Error("The key derivation cost is below the allowed minimum.")
}
