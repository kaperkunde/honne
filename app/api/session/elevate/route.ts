import { isSameOrigin } from "@kaperkunde/security"

import { AccountError, elevateSession } from "@/lib/account/service"
import { isAuthKey } from "@/lib/account/validate"
import { badRequest, json, readJson } from "@/lib/http"
import { limitAuth, tooMany } from "@/lib/limits"
import { requireSession, sessionErrorResponse } from "@/lib/session"

export const dynamic = "force-dynamic"

/** POST { authKey }: the password, proven, clears `limited` on this session. */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return json({ error: "forbidden" }, 403)
  try {
    const session = await requireSession(request.headers)
    const limited = limitAuth(request.headers, session.user.email)
    if (!limited.allowed) return tooMany(limited)
    const body = await readJson(request, 1024)
    if (!body || !isAuthKey(body.authKey)) return badRequest()
    await elevateSession(session, body.authKey)
    return json({ ok: true })
  } catch (error) {
    if (error instanceof AccountError)
      return json({ error: error.code }, error.status)
    return sessionErrorResponse(error)
  }
}
