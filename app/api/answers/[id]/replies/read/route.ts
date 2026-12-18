import { isSameOrigin } from "@kaperkunde/security"

import { json } from "@/lib/http"
import { markRepliesRead } from "@/lib/replies/service"
import { requireSession, sessionErrorResponse } from "@/lib/session"

export const dynamic = "force-dynamic"

/** POST: the answer page showed the thread, so the answerer's follow-ups count as opened. */
export async function POST(
  request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  if (!isSameOrigin(request)) return json({ error: "forbidden" }, 403)
  try {
    const { user } = await requireSession(request.headers)
    const { id } = await ctx.params
    await markRepliesRead(user.id, id)
    return json({ ok: true })
  } catch (error) {
    return sessionErrorResponse(error)
  }
}
