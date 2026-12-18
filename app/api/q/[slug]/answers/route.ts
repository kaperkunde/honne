import { isSameOrigin } from "@kaperkunde/security"

import { parseSubmission, submitAnswer } from "@/lib/answers/submit"
import { badRequest, json, readJson } from "@/lib/http"
import { limitAnswer, limitUnknownSlug, tooMany } from "@/lib/limits"
import { prisma } from "@/lib/prisma"
import { SLUG_RE } from "@/lib/questions/slug"
import { recordAnswerSent, recordReplyLinkMade } from "@/lib/stats"

export const dynamic = "force-dynamic"

/**
 * POST { epoch, ciphertext, mail?, reply? }. The answer arrives already sealed to the
 * asker's public key. `reply` is only the hash of the lookup token and the
 * answerer's own encrypted copy: the reply link itself never reaches here. Rate limits are in memory, keyed by a keyed hash of the
 * address. No body, address or user agent is logged or stored.
 */
export async function POST(
  request: Request,
  ctx: { params: Promise<{ slug: string }> },
) {
  if (!isSameOrigin(request)) return json({ error: "forbidden" }, 403)
  const { slug } = await ctx.params

  const known =
    SLUG_RE.test(slug) &&
    (await prisma.question.findUnique({
      where: { slug },
      select: { id: true },
    }))
  if (!known) {
    const miss = limitUnknownSlug(request.headers)
    return miss.allowed ? json({ error: "not_found" }, 404) : tooMany(miss)
  }
  const limited = limitAnswer(slug, request.headers)
  if (!limited.allowed) return tooMany(limited)

  const sub = parseSubmission(await readJson(request, 48 * 1024))
  if (!sub) return badRequest()

  const result = await submitAnswer(slug, sub)
  if (result.ok) {
    // A bare count: no slug, no visitor number, nothing attached.
    await recordAnswerSent(request.headers)
    if (result.replyLink) await recordReplyLinkMade(request.headers)
    return json({ ok: true }, 201)
  }
  return json(
    { error: result.error, ...(result.epoch ? { epoch: result.epoch } : {}) },
    result.status,
  )
}
