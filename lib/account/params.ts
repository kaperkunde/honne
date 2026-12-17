import { createHmac } from "node:crypto"

import { toB64 } from "@/lib/crypto/encoding"
import { KDF_DEFAULTS } from "@/lib/crypto/types"

export type AuthParams = { salt: string; ops: number; mem: number }

/**
 * What the sign-in page needs before it can derive anything. For an address
 * with no account the answer looks the same and never changes:
 * salt = HMAC(server secret, email)[:16], the default cost. So the endpoint
 * does not reveal who has an account.
 */
export function fakeParams(secret: string, email: string): AuthParams {
  const salt = createHmac("sha256", secret)
    .update(`honne/params/v1\0${email}`)
    .digest()
    .subarray(0, 16)
  return { salt: toB64(salt), ops: KDF_DEFAULTS.ops, mem: KDF_DEFAULTS.memKib }
}

export type ParamsLookup = (
  email: string,
) => Promise<{ salt: Uint8Array; ops: number; memKib: number } | null>

export async function paramsFor(
  secret: string,
  email: string,
  lookup: ParamsLookup,
): Promise<AuthParams> {
  const real = await lookup(email)
  if (!real) return fakeParams(secret, email)
  return { salt: toB64(real.salt), ops: real.ops, mem: real.memKib }
}
