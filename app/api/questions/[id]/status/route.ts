import { isSameOrigin } from "@kaperkunde/security"

import { badRequest, json, readJson } from "@/lib/http"
import { prisma } from "@/lib/prisma"
import { ownedQuestion } from "@/lib/questions/service"
import { recordAskerEvent } from "@/lib/stats"
import { requireSession, sessionErrorResponse } from "@/lib/session"

export const dynamic = "force-dynamic"

/**
 * POST { status: "LIVE" | "PAUSED" }. Open to a magic-link (limited) session:
 * pausing is the quick response to an unwanted answer.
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
    if (body?.status !== "LIVE" && body?.status !== "PAUSED")
      return badRequest()
    // Only a full session may turn a link back on.
    if (body.status === "LIVE" && session.limited) {
      return json({ error: "limited" }, 403)
    }
    const q = await ownedQuestion(user.id, id)
    if (!q) return json({ error: "not_found" }, 404)
    await prisma.question.update({
      where: { id: q.id },
      data: { status: body.status },
    })
    if (body.status === "PAUSED")
      await recordAskerEvent(request.headers, "question_paused")
    return json({ ok: true, status: body.status })
  } catch (error) {
    return sessionErrorResponse(error)
  }
}
