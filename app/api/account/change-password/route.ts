import { isSameOrigin } from "@kaperkunde/security"

import { AccountError, changePassword } from "@/lib/account/service"
import { isAuthKey, parseKeyRecord } from "@/lib/account/validate"
import { badRequest, json, readJson } from "@/lib/http"
import { limitAccount, tooMany } from "@/lib/limits"
import { requireFullSession, sessionErrorResponse } from "@/lib/session"

export const dynamic = "force-dynamic"

/**
 * POST { currentAuthKey, newAuthKey, key }: the old password is known, so the
 * same secret key is re-wrapped under a new salt. Same epoch; other sessions
 * are revoked.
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
      !isAuthKey(body.newAuthKey)
    ) {
      return badRequest()
    }
    await changePassword(session, body.currentAuthKey, body.newAuthKey, key)
    return json({ ok: true })
  } catch (error) {
    if (error instanceof AccountError)
      return json({ error: error.code }, error.status)
    return sessionErrorResponse(error)
  }
}
