import { json } from "@/lib/http"
import { limitUnknownSlug, tooMany } from "@/lib/limits"
import { getPublicQuestion } from "@/lib/questions/public"

export const dynamic = "force-dynamic"

/** The asker's current public key and settings, for a form whose copy went stale (409). */
export async function GET(
  request: Request,
  ctx: { params: Promise<{ slug: string }> },
) {
  const { slug } = await ctx.params
  const q = await getPublicQuestion(slug)
  if (!q) {
    const miss = limitUnknownSlug(request.headers)
    return miss.allowed ? json({ error: "not_found" }, 404) : tooMany(miss)
  }
  return json({
    state: q.state,
    epoch: q.epoch,
    publicKey: q.publicKey,
    notify: q.notify,
    requireName: q.requireName,
  })
}
