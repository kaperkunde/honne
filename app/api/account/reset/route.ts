import { isSameOrigin } from "@kaperkunde/security"

import { AccountError, resetPassword } from "@/lib/account/service"
import { isAuthKey, parseKeyRecord } from "@/lib/account/validate"
import { badRequest, json, readJson, str } from "@/lib/http"
import { limitAccount, tooMany } from "@/lib/limits"

export const dynamic = "force-dynamic"

/**
 * POST { token, authKey, key, forgetAck }. A new salt and a new keypair; the
 * old key row is retired, the epoch moves up, every session and magic link
 * is revoked. Old answers stay stored but unreadable.
 */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return json({ error: "forbidden" }, 403)
  const limited = limitAccount(request.headers)
  if (!limited.allowed) return tooMany(limited)

  const body = await readJson(request)
  const token = str(body?.token, 100)
  const key = parseKeyRecord(body?.key)
  if (!body || !token || !key || !isAuthKey(body.authKey)) return badRequest()
  if (body.forgetAck !== true) return badRequest("ack_required")
  try {
    await resetPassword(token, body.authKey, key)
  } catch (error) {
    if (error instanceof AccountError)
      return json({ error: error.code }, error.status)
    throw error
  }
  return json({ ok: true })
}
