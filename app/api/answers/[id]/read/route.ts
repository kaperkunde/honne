import { isSameOrigin } from "@kaperkunde/security"

import { json } from "@/lib/http"
import { prisma } from "@/lib/prisma"
import { requireSession, sessionErrorResponse } from "@/lib/session"

export const dynamic = "force-dynamic"

/** POST: marks the answer as read (the view opened it, unlocked). */
export async function POST(
  request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  if (!isSameOrigin(request)) return json({ error: "forbidden" }, 403)
  try {
    const { user } = await requireSession(request.headers)
    const { id } = await ctx.params
    await prisma.answer.updateMany({
      where: { id, userId: user.id, readAt: null },
      data: { readAt: new Date() },
    })
    return json({ ok: true })
  } catch (error) {
    return sessionErrorResponse(error)
  }
}
