import { isSameOrigin } from "@kaperkunde/security"

import { json } from "@/lib/http"
import { prisma } from "@/lib/prisma"
import { requireFullSession, sessionErrorResponse } from "@/lib/session"

export const dynamic = "force-dynamic"

/**
 * POST: deletes the account now: user, keys, questions, images, answers,
 * sessions and magic links (all by cascade). Needs a full session.
 */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return json({ error: "forbidden" }, 403)
  try {
    const { user } = await requireFullSession(request.headers)
    await prisma.magicLink.deleteMany({ where: { userId: user.id } })
    await prisma.user.delete({ where: { id: user.id } })
    return json({ ok: true })
  } catch (error) {
    return sessionErrorResponse(error)
  }
}
