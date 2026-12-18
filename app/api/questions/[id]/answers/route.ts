import { isSameOrigin } from "@kaperkunde/security"

import { toB64 } from "@/lib/crypto/encoding"
import { json } from "@/lib/http"
import { prisma } from "@/lib/prisma"
import { ownedQuestion } from "@/lib/questions/service"
import { replySummaries } from "@/lib/replies/service"
import {
  requireFullSession,
  requireSession,
  sessionErrorResponse,
} from "@/lib/session"

export const dynamic = "force-dynamic"
type Ctx = { params: Promise<{ id: string }> }

const PAGE_SIZE = 50

/**
 * GET ?cursor=<answer id>: the question's answers sealed to the current key,
 * newest first, 50 at a time, still encrypted. Older key epochs are only
 * counted (`legacy`): nobody can read them here.
 */
export async function GET(request: Request, ctx: Ctx) {
  try {
    const { user } = await requireSession(request.headers)
    const { id } = await ctx.params
    const q = await ownedQuestion(user.id, id)
    if (!q) return json({ error: "not_found" }, 404)
    const cursor = new URL(request.url).searchParams.get("cursor")
    const where = { questionId: q.id, keyEpoch: user.keyEpoch }
    const [rows, legacy, total] = await Promise.all([
      prisma.answer.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: PAGE_SIZE + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      }),
      prisma.answer.count({
        where: { questionId: q.id, keyEpoch: { lt: user.keyEpoch } },
      }),
      prisma.answer.count({ where }),
    ])
    const page = rows.slice(0, PAGE_SIZE)
    const replies = await replySummaries(
      user.id,
      page.map((a) => a.id),
    )
    return json({
      answers: page.map((a) => ({
        id: a.id,
        createdAt: a.createdAt.toISOString(),
        readAt: a.readAt?.toISOString() ?? null,
        ciphertext: toB64(new Uint8Array(a.ciphertext)),
        replies: replies.get(a.id) ?? { allowed: false, unread: 0 },
      })),
      next: rows.length > PAGE_SIZE ? page[page.length - 1].id : null,
      total,
      legacy,
    })
  } catch (error) {
    return sessionErrorResponse(error)
  }
}

/** DELETE ?legacy=1: the answers from before a password reset, all at once. */
export async function DELETE(request: Request, ctx: Ctx) {
  if (!isSameOrigin(request)) return json({ error: "forbidden" }, 403)
  try {
    const { user } = await requireFullSession(request.headers)
    const { id } = await ctx.params
    if (new URL(request.url).searchParams.get("legacy") !== "1")
      return json({ error: "bad_request" }, 400)
    const q = await ownedQuestion(user.id, id)
    if (!q) return json({ error: "not_found" }, 404)
    const result = await prisma.answer.deleteMany({
      where: { questionId: q.id, keyEpoch: { lt: user.keyEpoch } },
    })
    return json({ ok: true, deleted: result.count })
  } catch (error) {
    return sessionErrorResponse(error)
  }
}
