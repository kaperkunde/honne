import { isSameOrigin } from "@kaperkunde/security"

import { badRequest, json, readJson } from "@/lib/http"
import { limitFollowup, limitThreadOpen, tooMany } from "@/lib/limits"
import {
  findThread,
  parseMailText,
  parseThreadCiphertext,
  postFollowup,
} from "@/lib/replies/service"
import { recordFollowupSent } from "@/lib/stats"

export const dynamic = "force-dynamic"

/**
 * POST { lookup, ciphertext, mail?: { text } }: the answerer writes back. The
 * text arrives sealed under the thread key. `mail` is there only when the
 * asker has notifications on, exactly as with an answer, and holds nothing but
 * the text: never the thread key, never the link. Refusals say why in `error`
 * (closed, ended, paused, unreadable, thread_full, stale).
 */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return json({ error: "forbidden" }, 403)
  const open = limitThreadOpen(request.headers)
  if (!open.allowed) return tooMany(open)
  const body = await readJson(request, 48 * 1024)
  if (!body) return badRequest()
  const ciphertext = parseThreadCiphertext(body.ciphertext)
  if (!ciphertext) return badRequest()
  let mailText: string | null = null
  if (body.mail !== undefined && body.mail !== null) {
    const m = body.mail
    if (typeof m !== "object" || Array.isArray(m)) return badRequest()
    mailText = parseMailText((m as Record<string, unknown>).text)
    if (mailText === null) return badRequest()
  }

  const thread = await findThread(body.lookup)
  if (!thread) return json({ error: "not_found" }, 404)
  const limited = limitFollowup(thread.answerId, request.headers)
  if (!limited.allowed) return tooMany(limited)

  const result = await postFollowup(thread, { ciphertext, mailText })
  if (!result.ok) {
    return json(
      {
        error: result.error,
        ...(result.notify === undefined ? {} : { notify: result.notify }),
      },
      result.status,
    )
  }
  // A bare count: nothing attached.
  await recordFollowupSent(request.headers)
  return json({ id: result.id, createdAt: result.createdAt }, 201)
}
