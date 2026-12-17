import "server-only"

import { randomBytes } from "node:crypto"

import { getAuth } from "@/lib/auth"
import type { KeyRecord } from "@/lib/crypto/types"
import { recordToWire } from "@/lib/crypto/wire"
import { prisma } from "@/lib/prisma"
import type { AppSession } from "@/lib/session"

const bin = (b: Uint8Array) => new Uint8Array(b)

export class AccountError extends Error {
  constructor(
    readonly code: string,
    readonly status: 400 | 401 | 403 | 404 | 409,
  ) {
    super(code)
    this.name = "AccountError"
  }
}

/** Better Auth's own hash of the authKey (scrypt). */
export async function hashAuthKey(authKey: string): Promise<string> {
  return (await getAuth().$context).password.hash(authKey)
}

async function verifyAuthKey(hash: string, authKey: string): Promise<boolean> {
  return (await getAuth().$context).password.verify({ hash, password: authKey })
}

async function credentialHash(userId: string): Promise<string | null> {
  const account = await prisma.account.findFirst({
    where: { userId, providerId: "credential" },
    select: { password: true },
  })
  return account?.password ?? null
}

/** Whether `authKey` is this user's current password. */
export async function checkAuthKey(
  userId: string,
  authKey: string,
): Promise<boolean> {
  const hash = await credentialHash(userId)
  return hash ? verifyAuthKey(hash, authKey) : false
}

function keyData(userId: string, key: KeyRecord) {
  return {
    userId,
    epoch: key.epoch,
    publicKey: bin(key.publicKey),
    wrappedSecretKey: bin(key.wrappedSecretKey),
    wrapNonce: bin(key.wrapNonce),
    kdfSalt: bin(key.kdfSalt),
    kdfOps: key.kdfOps,
    kdfMemKib: key.kdfMemKib,
  }
}

/** The key row for the user's current epoch, as the JSON the browser gets. */
export async function currentKeyWire(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { keyEpoch: true },
  })
  if (!user) return null
  const row = await prisma.userKey.findUnique({
    where: { userId_epoch: { userId, epoch: user.keyEpoch } },
  })
  if (!row) return null
  return {
    userId,
    ...recordToWire({
      epoch: row.epoch,
      publicKey: row.publicKey,
      wrappedSecretKey: row.wrappedSecretKey,
      wrapNonce: row.wrapNonce,
      kdfSalt: row.kdfSalt,
      kdfOps: row.kdfOps,
      kdfMemKib: row.kdfMemKib,
    }),
  }
}

/** For /api/auth/params: the current salt and cost of an account, or null. */
export async function paramsLookup(email: string) {
  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, keyEpoch: true },
  })
  if (!user) return null
  const row = await prisma.userKey.findUnique({
    where: { userId_epoch: { userId: user.id, epoch: user.keyEpoch } },
    select: { kdfSalt: true, kdfOps: true, kdfMemKib: true },
  })
  return row
    ? {
        salt: new Uint8Array(row.kdfSalt),
        ops: row.kdfOps,
        memKib: row.kdfMemKib,
      }
    : null
}

export type SignUpInput = {
  userId: string
  email: string
  name: string
  authKey: string
  key: KeyRecord
}

/**
 * One transaction: user, credential account and key epoch 1. Either all of
 * them exist or none does, so there is never an account without a key.
 */
export async function createAccount(input: SignUpInput): Promise<void> {
  const passwordHash = await hashAuthKey(input.authKey)
  const now = new Date()
  try {
    await prisma.$transaction(async (tx) => {
      await tx.user.create({
        data: {
          id: input.userId,
          email: input.email,
          name: input.name,
          emailVerified: false,
          ageConfirmedAt: now,
          forgetAckAt: now,
          keyEpoch: 1,
        },
      })
      await tx.account.create({
        data: {
          id: randomBytes(16).toString("base64url"),
          accountId: input.userId,
          providerId: "credential",
          userId: input.userId,
          password: passwordHash,
        },
      })
      await tx.userKey.create({ data: keyData(input.userId, input.key) })
    })
  } catch (error) {
    if ((error as { code?: string }).code === "P2002") {
      throw new AccountError("email_taken", 409)
    }
    throw error
  }
}

/** Sends the verification mail. Failure is not fatal: the dashboard banner offers a resend. */
export async function sendVerification(email: string): Promise<boolean> {
  try {
    await getAuth().api.sendVerificationEmail({
      body: { email, callbackURL: "/dashboard" },
    })
    return true
  } catch {
    return false
  }
}

/**
 * Installs a new key epoch and a new password in one transaction: retire the
 * current key row (kept, not deleted), insert epoch + 1, bump User.keyEpoch,
 * set the password, and revoke sessions and magic links. Answers from older
 * epochs stay stored.
 */
async function rotate(
  userId: string,
  authKey: string,
  key: KeyRecord,
  opts: {
    keepSessionToken?: string
    markVerified?: boolean
    consumeToken?: string
  },
): Promise<void> {
  const passwordHash = await hashAuthKey(authKey)
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { keyEpoch: true },
  })
  if (!user) throw new AccountError("not_found", 404)
  if (key.epoch !== user.keyEpoch + 1)
    throw new AccountError("stale_epoch", 409)
  const now = new Date()

  await prisma.$transaction(async (tx) => {
    // Only one rotation can move keyEpoch from N to N + 1.
    const moved = await tx.user.updateMany({
      where: { id: userId, keyEpoch: user.keyEpoch },
      data: {
        keyEpoch: key.epoch,
        ...(opts.markVerified ? { emailVerified: true } : {}),
      },
    })
    if (moved.count !== 1) throw new AccountError("stale_epoch", 409)
    await tx.userKey.updateMany({
      where: { userId, epoch: user.keyEpoch },
      data: { retiredAt: now },
    })
    await tx.userKey.create({ data: keyData(userId, key) })
    await tx.account.updateMany({
      where: { userId, providerId: "credential" },
      data: { password: passwordHash },
    })
    await tx.session.deleteMany({
      where: {
        userId,
        ...(opts.keepSessionToken
          ? { token: { not: opts.keepSessionToken } }
          : {}),
      },
    })
    await tx.magicLink.deleteMany({ where: { userId } })
    if (opts.consumeToken) {
      await tx.verification.deleteMany({
        where: { identifier: `reset-password:${opts.consumeToken}` },
      })
    }
  })
}

/** Forgotten password: the emailed token proves the mailbox; the keys are new. */
export async function resetPassword(
  token: string,
  authKey: string,
  key: KeyRecord,
): Promise<void> {
  const row = await prisma.verification.findFirst({
    where: { identifier: `reset-password:${token}` },
  })
  if (!row || row.expiresAt.getTime() < Date.now()) {
    throw new AccountError("invalid_token", 400)
  }
  await rotate(row.value, authKey, key, {
    markVerified: true,
    consumeToken: token,
  })
}

/** Repair: signed in, current password proven again, install a fresh epoch. */
export async function rekey(
  session: AppSession,
  currentAuthKey: string,
  newAuthKey: string,
  key: KeyRecord,
): Promise<void> {
  if (!(await checkAuthKey(session.user.id, currentAuthKey))) {
    throw new AccountError("wrong_password", 403)
  }
  await rotate(session.user.id, newAuthKey, key, {
    keepSessionToken: session.session.token,
  })
}

/**
 * Password change with the old password known: the same keypair, re-wrapped.
 * Same epoch, so old answers stay readable. Other sessions are revoked.
 */
export async function changePassword(
  session: AppSession,
  currentAuthKey: string,
  newAuthKey: string,
  key: KeyRecord,
): Promise<void> {
  const userId = session.user.id
  if (!(await checkAuthKey(userId, currentAuthKey))) {
    throw new AccountError("wrong_password", 403)
  }
  const current = await prisma.userKey.findUnique({
    where: { userId_epoch: { userId, epoch: session.user.keyEpoch } },
  })
  if (!current || key.epoch !== current.epoch)
    throw new AccountError("stale_epoch", 409)
  // The same keypair: only the wrapping changes.
  if (
    Buffer.compare(
      Buffer.from(current.publicKey),
      Buffer.from(key.publicKey),
    ) !== 0
  ) {
    throw new AccountError("bad_request", 400)
  }
  const passwordHash = await hashAuthKey(newAuthKey)
  await prisma.$transaction(async (tx) => {
    await tx.userKey.update({
      where: { userId_epoch: { userId, epoch: current.epoch } },
      data: {
        wrappedSecretKey: bin(key.wrappedSecretKey),
        wrapNonce: bin(key.wrapNonce),
        kdfSalt: bin(key.kdfSalt),
        kdfOps: key.kdfOps,
        kdfMemKib: key.kdfMemKib,
      },
    })
    await tx.account.updateMany({
      where: { userId, providerId: "credential" },
      data: { password: passwordHash },
    })
    await tx.session.deleteMany({
      where: { userId, token: { not: session.session.token } },
    })
    // A forwarded email must not keep working after the password changed.
    await tx.magicLink.deleteMany({ where: { userId } })
  })
}

/** Entering the password clears `limited`. */
export async function elevateSession(
  session: AppSession,
  authKey: string,
): Promise<void> {
  if (!(await checkAuthKey(session.user.id, authKey))) {
    throw new AccountError("wrong_password", 403)
  }
  await prisma.session.update({
    where: { id: session.session.id },
    // Back to a normal sign-in: 180 days from now (a magic-link session is short).
    data: {
      limited: false,
      expiresAt: new Date(Date.now() + 180 * 86_400_000),
    },
  })
}
