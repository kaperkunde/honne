import { isSameOrigin } from "@kaperkunde/security"

import { AccountError, rekey } from "@/lib/account/service"
import { isAuthKey, parseKeyRecord } from "@/lib/account/validate"
import { badRequest, json, readJson } from "@/lib/http"
import { limitAccount, tooMany } from "@/lib/limits"
import { requireFullSession, sessionErrorResponse } from "@/lib/session"

export const dynamic = "force-dynamic"

/**
 * POST { currentAuthKey, authKey, key, forgetAck }. Repair: the password was
 * reset but the key rotation failed, or the secret key cannot be opened.
 * Needs a full session and the current password proven again; installs a new epoch.
 */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return json({ error: "forbidden" }, 403)
  const limited = limitAccount(request.headers)
  if (!limited.allowed) return tooMany(limited)
  try {
    const session = await requireFullSession(request.headers)
    const body = await readJson(request)
    const key = parseKeyRecord(body?.key)
    if (
      !body ||
      !key ||
      !isAuthKey(body.currentAuthKey) ||
      !isAuthKey(body.authKey)
    ) {
      return badRequest()
    }
    if (body.forgetAck !== true) return badRequest("ack_required")
    await rekey(session, body.currentAuthKey, body.authKey, key)
    return json({ ok: true })
  } catch (error) {
    if (error instanceof AccountError)
      return json({ error: error.code }, error.status)
    return sessionErrorResponse(error)
  }
}
