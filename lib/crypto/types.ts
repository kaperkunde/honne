import type sodiumModule from "libsodium-wrappers-sumo"

/** The libsodium module, once `ready`. Every pure function takes it as a parameter. */
export type Sodium = typeof sodiumModule

/** Argon2id cost, stored per UserKey row so it can be raised later. */
export type KdfParams = {
  /** opslimit (iterations) */
  ops: number
  /** memory in KiB */
  memKib: number
}

/** RFC 9106 second recommended profile: 3 passes, 64 MiB. About 1 s on a phone. */
export const KDF_DEFAULTS: KdfParams = { ops: 3, memKib: 64 * 1024 }

/** What the server stores for one key epoch (all binary fields as raw bytes). */
export type KeyRecord = {
  epoch: number
  publicKey: Uint8Array
  wrappedSecretKey: Uint8Array
  wrapNonce: Uint8Array
  kdfSalt: Uint8Array
  kdfOps: number
  kdfMemKib: number
}

/** The same record as JSON, binary fields as base64url without padding. */
export type KeyRecordWire = {
  epoch: number
  publicKey: string
  wrappedSecretKey: string
  wrapNonce: string
  kdfSalt: string
  kdfOps: number
  kdfMemKib: number
}

export class WrongPasswordError extends Error {
  constructor() {
    super("The password does not open this key.")
    this.name = "WrongPasswordError"
  }
}

export class OpenError extends Error {
  constructor(message = "This answer cannot be opened with this key.") {
    super(message)
    this.name = "OpenError"
  }
}
