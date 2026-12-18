import { isSameOrigin } from "@kaperkunde/security"

import { badRequest, json, readJson } from "@/lib/http"
import { setThreadClosed } from "@/lib/replies/service"
import { requireSession, sessionErrorResponse } from "@/lib/session"

export const dynamic = "force-dynamic"

/**
 * POST { closed: boolean }. Closing is the quick stop, so a magic-link
 * (limited) session may do it, like pausing. Reopening needs a full session,
 * and a thread the answerer ended stays ended.
 */
export async function POST(
  request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  if (!isSameOrigin(request)) return json({ error: "forbidden" }, 403)
  try {
    const { user, session } = await requireSession(request.headers)
    const { id } = await ctx.params
    const body = await readJson(request, 256)
    if (typeof body?.closed !== "boolean") return badRequest()
    if (!body.closed && session.limited) return json({ error: "limited" }, 403)
    const result = await setThreadClosed(user.id, id, body.closed)
    if (result === "not_found") return json({ error: "not_found" }, 404)
    if (result === "ended") return json({ error: "ended" }, 409)
    return json({ ok: true, closed: body.closed })
  } catch (error) {
    return sessionErrorResponse(error)
  }
}
