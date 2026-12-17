import { fromB64, toB64 } from "./encoding"
import type { KeyRecord, KeyRecordWire } from "./types"

export function recordToWire(record: KeyRecord): KeyRecordWire {
  return {
    epoch: record.epoch,
    publicKey: toB64(record.publicKey),
    wrappedSecretKey: toB64(record.wrappedSecretKey),
    wrapNonce: toB64(record.wrapNonce),
    kdfSalt: toB64(record.kdfSalt),
    kdfOps: record.kdfOps,
    kdfMemKib: record.kdfMemKib,
  }
}

export function recordFromWire(wire: KeyRecordWire): KeyRecord {
  return {
    epoch: wire.epoch,
    publicKey: fromB64(wire.publicKey),
    wrappedSecretKey: fromB64(wire.wrappedSecretKey),
    wrapNonce: fromB64(wire.wrapNonce),
    kdfSalt: fromB64(wire.kdfSalt),
    kdfOps: wire.kdfOps,
    kdfMemKib: wire.kdfMemKib,
  }
}
