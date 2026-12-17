import { isSameOrigin } from "@kaperkunde/security"

import { json } from "@/lib/http"
import { ownedQuestion, regenerateSlug } from "@/lib/questions/service"
import { recordAskerEvent } from "@/lib/stats"
import { requireFullSession, sessionErrorResponse } from "@/lib/session"

export const dynamic = "force-dynamic"

/** POST: "Make a new link". The old slug stops working at once. */
export async function POST(
  request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  if (!isSameOrigin(request)) return json({ error: "forbidden" }, 403)
  try {
    const { user } = await requireFullSession(request.headers)
    const { id } = await ctx.params
    const q = await ownedQuestion(user.id, id)
    if (!q) return json({ error: "not_found" }, 404)
    const updated = await regenerateSlug(q.id)
    await recordAskerEvent(request.headers, "link_regenerated")
    return json({ ok: true, slug: updated.slug })
  } catch (error) {
    return sessionErrorResponse(error)
  }
}
