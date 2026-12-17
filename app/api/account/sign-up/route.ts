import { isSameOrigin } from "@kaperkunde/security"

import {
  AccountError,
  createAccount,
  sendVerification,
} from "@/lib/account/service"
import {
  cleanEmail,
  cleanName,
  isAuthKey,
  isUserId,
  parseKeyRecord,
} from "@/lib/account/validate"
import { badRequest, json, readJson } from "@/lib/http"
import { limitAccount, tooMany } from "@/lib/limits"
import { recordSignupStep } from "@/lib/stats"

export const dynamic = "force-dynamic"

/**
 * POST { userId, email, name?, authKey, key, ageConfirmed, forgetAck }.
 * The browser made the salt, keys and wrapping; this stores them with the new
 * account in one transaction. The client then signs in with the authKey.
 */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return json({ error: "forbidden" }, 403)
  const limited = limitAccount(request.headers)
  if (!limited.allowed) return tooMany(limited)

  const body = await readJson(request)
  if (!body) return badRequest()
  const email = cleanEmail(body.email)
  const name = cleanName(body.name)
  const key = parseKeyRecord(body.key)
  if (
    !email ||
    name === null ||
    !key ||
    key.epoch !== 1 ||
    !isUserId(body.userId) ||
    !isAuthKey(body.authKey)
  ) {
    return badRequest()
  }
  if (body.ageConfirmed !== true) return badRequest("age_required")
  if (body.forgetAck !== true) return badRequest("ack_required")

  try {
    await createAccount({
      userId: body.userId,
      email,
      name,
      authKey: body.authKey,
      key,
    })
  } catch (error) {
    if (error instanceof AccountError)
      return json({ error: error.code }, error.status)
    throw error
  }
  await recordSignupStep(request.headers, "account_created")
  const mailed = await sendVerification(email)
  return json({ ok: true, verificationSent: mailed }, 201)
}
