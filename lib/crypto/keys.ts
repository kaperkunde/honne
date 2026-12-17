import { concat, u32be, utf8 } from "./encoding"
import { deriveKeys, newSalt } from "./kdf"
import {
  KDF_DEFAULTS,
  WrongPasswordError,
  type KdfParams,
  type KeyRecord,
  type Sodium,
} from "./types"

const AAD_LABEL = "honne/sk/v1"

/** Associated data that binds a wrapped secret key to its owner, epoch and public key. */
export function wrapAad(
  userId: string,
  epoch: number,
  publicKey: Uint8Array,
): Uint8Array {
  return concat(
    utf8(AAD_LABEL),
    new Uint8Array([0]),
    utf8(userId),
    new Uint8Array([0]),
    u32be(epoch),
    publicKey,
  )
}

export function generateKeypair(sodium: Sodium) {
  const { publicKey, privateKey } = sodium.crypto_box_keypair()
  return { publicKey, secretKey: privateKey }
}

/** XChaCha20-Poly1305-IETF(kek, nonce24, sk, aad). */
export function wrapSecretKey(
  sodium: Sodium,
  args: {
    kek: Uint8Array
    secretKey: Uint8Array
    publicKey: Uint8Array
    userId: string
    epoch: number
  },
): { wrapped: Uint8Array; nonce: Uint8Array } {
  const nonce = sodium.randombytes_buf(
    sodium.crypto_aead_xchacha20poly1305_ietf_NPUBBYTES,
  )
  const wrapped = sodium.crypto_aead_xchacha20poly1305_ietf_encrypt(
    args.secretKey,
    wrapAad(args.userId, args.epoch, args.publicKey),
    null,
    nonce,
    args.kek,
  )
  return { wrapped, nonce }
}

/**
 * Opens the wrapped secret key. A failed AEAD open is how a wrong password
 * shows itself, locally, with no server round trip. Also checks that the
 * secret key really belongs to the stored public key.
 */
export function unwrapSecretKey(
  sodium: Sodium,
  args: {
    kek: Uint8Array
    record: Pick<
      KeyRecord,
      "wrappedSecretKey" | "wrapNonce" | "publicKey" | "epoch"
    >
    userId: string
  },
): Uint8Array {
  let sk: Uint8Array
  try {
    sk = sodium.crypto_aead_xchacha20poly1305_ietf_decrypt(
      null,
      args.record.wrappedSecretKey,
      wrapAad(args.userId, args.record.epoch, args.record.publicKey),
      args.record.wrapNonce,
      args.kek,
    )
  } catch {
    throw new WrongPasswordError()
  }
  const pk = sodium.crypto_scalarmult_base(sk)
  if (!sodium.memcmp(pk, args.record.publicKey)) {
    sodium.memzero(sk)
    throw new WrongPasswordError()
  }
  return sk
}

export type NewKeyBundle = {
  /** Sent as the Better Auth password. */
  authKey: string
  record: KeyRecord
  /** Stays in the browser. */
  secretKey: Uint8Array
}

/** Sign-up and reset: fresh salt, fresh keypair, everything wrapped under the new password. */
export function createKeyBundle(
  sodium: Sodium,
  args: {
    password: string
    userId: string
    epoch: number
    params?: KdfParams
  },
): NewKeyBundle {
  const params = args.params ?? KDF_DEFAULTS
  const salt = newSalt(sodium)
  const { authKey, kek } = deriveKeys(sodium, args.password, salt, params)
  const { publicKey, secretKey } = generateKeypair(sodium)
  const { wrapped, nonce } = wrapSecretKey(sodium, {
    kek,
    secretKey,
    publicKey,
    userId: args.userId,
    epoch: args.epoch,
  })
  sodium.memzero(kek)
  return {
    authKey,
    secretKey,
    record: {
      epoch: args.epoch,
      publicKey,
      wrappedSecretKey: wrapped,
      wrapNonce: nonce,
      kdfSalt: salt,
      kdfOps: params.ops,
      kdfMemKib: params.memKib,
    },
  }
}

/** Sign-in and unlock: password plus the stored record gives authKey and the secret key. */
export function unlockKeyRecord(
  sodium: Sodium,
  args: { password: string; userId: string; record: KeyRecord },
): { authKey: string; secretKey: Uint8Array } {
  const { authKey, kek } = deriveKeys(
    sodium,
    args.password,
    args.record.kdfSalt,
    { ops: args.record.kdfOps, memKib: args.record.kdfMemKib },
  )
  try {
    const secretKey = unwrapSecretKey(sodium, {
      kek,
      record: args.record,
      userId: args.userId,
    })
    return { authKey, secretKey }
  } finally {
    sodium.memzero(kek)
  }
}

/**
 * Password change with the old password known: new salt, the same keypair
 * re-wrapped, same epoch. Answers sealed to the same public key stay readable.
 */
export function changePasswordKeys(
  sodium: Sodium,
  args: {
    oldPassword: string
    newPassword: string
    userId: string
    record: KeyRecord
    params?: KdfParams
  },
): { oldAuthKey: string; newAuthKey: string; record: KeyRecord } {
  const { authKey: oldAuthKey, secretKey } = unlockKeyRecord(sodium, {
    password: args.oldPassword,
    userId: args.userId,
    record: args.record,
  })
  const params = args.params ?? {
    ops: args.record.kdfOps,
    memKib: args.record.kdfMemKib,
  }
  const salt = newSalt(sodium)
  const { authKey: newAuthKey, kek } = deriveKeys(
    sodium,
    args.newPassword,
    salt,
    params,
  )
  const { wrapped, nonce } = wrapSecretKey(sodium, {
    kek,
    secretKey,
    publicKey: args.record.publicKey,
    userId: args.userId,
    epoch: args.record.epoch,
  })
  sodium.memzero(kek)
  sodium.memzero(secretKey)
  return {
    oldAuthKey,
    newAuthKey,
    record: {
      ...args.record,
      wrappedSecretKey: wrapped,
      wrapNonce: nonce,
      kdfSalt: salt,
      kdfOps: params.ops,
      kdfMemKib: params.memKib,
    },
  }
}
