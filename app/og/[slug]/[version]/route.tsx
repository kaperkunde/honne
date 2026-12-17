import { limitOg, limitUnknownSlug, tooMany } from "@/lib/limits"
import { prisma } from "@/lib/prisma"
import { renderOgCard } from "@/lib/questions/og-card"
import { SLUG_RE } from "@/lib/questions/slug"
import type { Tone } from "@/lib/questions/validate"

export const dynamic = "force-dynamic"

const IMMUTABLE = "public, max-age=31536000, immutable"

/**
 * The share image for a stored question, by slug; never free text. The version
 * in the URL busts caches when the question or image changes.
 */
export async function GET(
  request: Request,
  ctx: { params: Promise<{ slug: string; version: string }> },
) {
  const { slug, version } = await ctx.params
  const limited = limitOg(request.headers)
  if (!limited.allowed) return tooMany(limited)

  const q = SLUG_RE.test(slug)
    ? await prisma.question.findUnique({
        where: { slug },
        select: {
          id: true,
          text: true,
          ogTone: true,
          imageMode: true,
          imageVersion: true,
        },
      })
    : null
  if (!q) {
    const miss = limitUnknownSlug(request.headers)
    return miss.allowed
      ? new Response("Not found", { status: 404 })
      : tooMany(miss)
  }
  const cache =
    version === String(q.imageVersion) ? IMMUTABLE : "public, max-age=300"

  if (q.imageMode === "UPLOADED") {
    const image = await prisma.questionImage.findUnique({
      where: { questionId: q.id },
    })
    if (image) {
      return new Response(new Uint8Array(image.bytes), {
        headers: { "Content-Type": image.mime, "Cache-Control": cache },
      })
    }
  }
  const res = await renderOgCard(q.text, q.ogTone as Tone)
  res.headers.set("Cache-Control", cache)
  return res
}
