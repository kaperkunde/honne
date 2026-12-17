import { isSameOrigin } from "@kaperkunde/security"

import { toB64 } from "@/lib/crypto/encoding"
import { json } from "@/lib/http"
import { prisma } from "@/lib/prisma"
import { requireSession, sessionErrorResponse } from "@/lib/session"

export const dynamic = "force-dynamic"
type Ctx = { params: Promise<{ id: string }> }

/** One answer, still encrypted, with its place among the question's answers. */
export async function GET(request: Request, ctx: Ctx) {
  try {
    const { user } = await requireSession(request.headers)
    const { id } = await ctx.params
    const a = await prisma.answer.findFirst({
      where: { id, userId: user.id },
      include: {
        question: {
          select: { id: true, slug: true, text: true, createdAt: true },
        },
      },
    })
    if (!a) return json({ error: "not_found" }, 404)
    const base = { questionId: a.questionId, keyEpoch: user.keyEpoch }
    const [newer, older, newerCount, total] = await Promise.all([
      prisma.answer.findFirst({
        where: {
          ...base,
          OR: [
            { createdAt: { gt: a.createdAt } },
            { createdAt: a.createdAt, id: { gt: a.id } },
          ],
        },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: { id: true },
      }),
      prisma.answer.findFirst({
        where: {
          ...base,
          OR: [
            { createdAt: { lt: a.createdAt } },
            { createdAt: a.createdAt, id: { lt: a.id } },
          ],
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: { id: true },
      }),
      prisma.answer.count({
        where: {
          ...base,
          OR: [
            { createdAt: { gt: a.createdAt } },
            { createdAt: a.createdAt, id: { gt: a.id } },
          ],
        },
      }),
      prisma.answer.count({ where: base }),
    ])
    const readable = a.keyEpoch === user.keyEpoch
    return json({
      id: a.id,
      readable,
      ciphertext: readable ? toB64(new Uint8Array(a.ciphertext)) : null,
      createdAt: a.createdAt.toISOString(),
      readAt: a.readAt?.toISOString() ?? null,
      question: {
        id: a.question.id,
        slug: a.question.slug,
        text: a.question.text,
        createdAt: a.question.createdAt.toISOString(),
      },
      newerId: readable ? (newer?.id ?? null) : null,
      olderId: readable ? (older?.id ?? null) : null,
      position: readable ? newerCount + 1 : null,
      total,
    })
  } catch (error) {
    return sessionErrorResponse(error)
  }
}

/** Open to a magic-link session: deleting an unwanted answer is the point. */
export async function DELETE(request: Request, ctx: Ctx) {
  if (!isSameOrigin(request)) return json({ error: "forbidden" }, 403)
  try {
    const { user } = await requireSession(request.headers)
    const { id } = await ctx.params
    const result = await prisma.answer.deleteMany({
      where: { id, userId: user.id },
    })
    return result.count ? json({ ok: true }) : json({ error: "not_found" }, 404)
  } catch (error) {
    return sessionErrorResponse(error)
  }
}
