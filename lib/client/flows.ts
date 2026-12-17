"use client"

import {
  KDF_DEFAULTS,
  browserDeviceStore,
  changePasswordKeys,
  createKeyBundle,
  deriveKeys,
  loadSodium,
  assertKdfCost,
  recordFromWire,
  recordToWire,
  toB64,
  unwrapSecretKey,
  type KeyRecordWire,
} from "@/lib/crypto"

import { authClient } from "./auth-client"
import { getVault } from "@/lib/vault/vault"

export const MIN_PASSWORD = 12

export class FlowError extends Error {
  constructor(
    readonly code: string,
    message?: string,
  ) {
    super(message ?? code)
    this.name = "FlowError"
  }
}

async function post<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
  const data = (await res.json().catch(() => ({}))) as T & { error?: string }
  if (!res.ok) throw new FlowError(data.error ?? `http_${res.status}`)
  return data
}

/** Password rules checked in the browser only: the server never sees the password. */
export function passwordProblem(password: string): string | null {
  return password.normalize("NFKC").length < MIN_PASSWORD
    ? `Use at least ${MIN_PASSWORD} characters. A few random words work well.`
    : null
}

function newUserId(sodium: { randombytes_buf(n: number): Uint8Array }): string {
  return toB64(sodium.randombytes_buf(16))
}

/** Sign-up: keys are made here, then stored with the account; then we sign in. */
export async function signUp(input: {
  email: string
  password: string
  name: string
  ageConfirmed: boolean
  forgetAck: boolean
}): Promise<void> {
  const problem = passwordProblem(input.password)
  if (problem) throw new FlowError("weak_password", problem)
  const sodium = await loadSodium()
  const userId = newUserId(sodium)
  const bundle = createKeyBundle(sodium, {
    password: input.password,
    userId,
    epoch: 1,
    params: KDF_DEFAULTS,
  })
  await post("/api/account/sign-up", {
    userId,
    email: input.email,
    name: input.name,
    authKey: bundle.authKey,
    key: recordToWire(bundle.record),
    ageConfirmed: input.ageConfirmed,
    forgetAck: input.forgetAck,
  })
  const res = await authClient.signIn.email({
    email: input.email,
    password: bundle.authKey,
  })
  if (res.error) throw new FlowError("sign_in_failed")
  await getVault().adopt(
    userId,
    bundle.record.epoch,
    bundle.record.publicKey,
    bundle.secretKey,
  )
}

/** Sign-in: fetch the salt, derive, sign in with the authKey, open the key locally. */
export async function signIn(input: {
  email: string
  password: string
}): Promise<void> {
  const sodium = await loadSodium()
  const params = await post<{ salt: string; ops: number; mem: number }>(
    "/api/auth/params",
    { email: input.email },
  )
  const { fromB64 } = await import("@/lib/crypto/encoding")
  // A server must not be able to talk the browser into a cheap derivation.
  assertKdfCost({ ops: params.ops, memKib: params.mem })
  const { authKey, kek } = deriveKeys(
    sodium,
    input.password,
    fromB64(params.salt),
    {
      ops: params.ops,
      memKib: params.mem,
    },
  )
  const res = await authClient.signIn.email({
    email: input.email,
    password: authKey,
  })
  if (res.error) {
    sodium.memzero(kek)
    throw new FlowError("invalid_credentials")
  }
  // Open the key with the kek we already have: no second Argon2 run.
  const keyRes = await fetch("/api/account/key", { credentials: "same-origin" })
  if (!keyRes.ok) return
  const wire = (await keyRes.json()) as KeyRecordWire & { userId: string }
  const record = recordFromWire(wire)
  try {
    const secretKey = unwrapSecretKey(sodium, {
      kek,
      record,
      userId: wire.userId,
    })
    await getVault().adopt(
      wire.userId,
      record.epoch,
      record.publicKey,
      secretKey,
    )
  } catch {
    // Signed in, key not opened: the dashboard shows the lock card.
  } finally {
    sodium.memzero(kek)
  }
}

/** Forgotten password: a new salt and a new keypair; old answers stay unreadable. */
export async function resetPassword(input: {
  token: string
  password: string
  forgetAck: boolean
}): Promise<void> {
  const problem = passwordProblem(input.password)
  if (problem) throw new FlowError("weak_password", problem)
  const info = await post<{ userId: string; epoch: number }>(
    "/api/account/reset/info",
    {
      token: input.token,
    },
  )
  const sodium = await loadSodium()
  const bundle = createKeyBundle(sodium, {
    password: input.password,
    userId: info.userId,
    epoch: info.epoch,
    params: KDF_DEFAULTS,
  })
  await post("/api/account/reset", {
    token: input.token,
    authKey: bundle.authKey,
    key: recordToWire(bundle.record),
    forgetAck: input.forgetAck,
  })
  sodium.memzero(bundle.secretKey)
  // Whatever key this device held is from before the reset.
  await browserDeviceStore().clear()
}

/** Password change with the old password known: the same secret key, re-wrapped. */
export async function changePassword(input: {
  currentPassword: string
  newPassword: string
}): Promise<void> {
  const problem = passwordProblem(input.newPassword)
  if (problem) throw new FlowError("weak_password", problem)
  const sodium = await loadSodium()
  const keyRes = await fetch("/api/account/key", { credentials: "same-origin" })
  if (!keyRes.ok) throw new FlowError("no_key")
  const wire = (await keyRes.json()) as KeyRecordWire & { userId: string }
  let result
  try {
    result = changePasswordKeys(sodium, {
      oldPassword: input.currentPassword,
      newPassword: input.newPassword,
      userId: wire.userId,
      record: recordFromWire(wire),
      params: KDF_DEFAULTS,
    })
  } catch {
    throw new FlowError("wrong_password")
  }
  await post("/api/account/change-password", {
    currentAuthKey: result.oldAuthKey,
    newAuthKey: result.newAuthKey,
    key: recordToWire(result.record),
  })
}

export async function signOut(): Promise<void> {
  await getVault().lock()
  await authClient.signOut()
}
