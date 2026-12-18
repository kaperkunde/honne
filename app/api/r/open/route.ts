import { isSameOrigin } from "@kaperkunde/security"

import { badRequest, json, readJson } from "@/lib/http"
import { limitThreadOpen, tooMany } from "@/lib/limits"
import { findThread, openThreadView } from "@/lib/replies/service"

export const dynamic = "force-dynamic"

/**
 * POST { lookup }. The /r page derived the lookup token from the secret in
 * the link's fragment and sends it in the body, never in a URL. Counted per
 * client like every miss, so the token cannot be guessed at speed. Nothing
 * about the request is logged or stored.
 */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return json({ error: "forbidden" }, 403)
  const limited = limitThreadOpen(request.headers)
  if (!limited.allowed) return tooMany(limited)
  const body = await readJson(request, 1024)
  if (!body) return badRequest()
  const thread = await findThread(body.lookup)
  if (!thread) return json({ error: "not_found" }, 404)
  return json(await openThreadView(thread))
}
