import { isSameOrigin } from "@kaperkunde/security"

import { badRequest, json, readJson } from "@/lib/http"
import { limitThreadOpen, tooMany } from "@/lib/limits"
import { endThread, findThread } from "@/lib/replies/service"

export const dynamic = "force-dynamic"

/**
 * POST { lookup }: the answerer ends the thread. Nothing more can be posted
 * to it or emailed from it, and the asker cannot reopen it.
 */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return json({ error: "forbidden" }, 403)
  const limited = limitThreadOpen(request.headers)
  if (!limited.allowed) return tooMany(limited)
  const body = await readJson(request, 1024)
  if (!body) return badRequest()
  const thread = await findThread(body.lookup)
  if (!thread) return json({ error: "not_found" }, 404)
  await endThread(thread)
  return json({ ok: true })
}
