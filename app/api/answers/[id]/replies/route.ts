import { isSameOrigin } from "@kaperkunde/security"

import { SAFE_EMAIL } from "@/lib/crypto/seal"
import { badRequest, json, readJson } from "@/lib/http"
import { CAPS, limitReply, limitReplyMail, tooMany } from "@/lib/limits"
import {
  askerThreadView,
  parseMailText,
  parseThreadCiphertext,
  postReply,
} from "@/lib/replies/service"
import {
  requireFullSession,
  requireSession,
  sessionErrorResponse,
} from "@/lib/session"
import { recordAskerEvent } from "@/lib/stats"

export const dynamic = "force-dynamic"
type Ctx = { params: Promise<{ id: string }> }

/** The thread under one of the asker's answers, still encrypted. Any session may read it. */
export async function GET(request: Request, ctx: Ctx) {
  try {
    const { user } = await requireSession(request.headers)
    const { id } = await ctx.params
    const view = await askerThreadView(user, id)
    return view ? json(view) : json({ error: "not_found" }, 404)
  } catch (error) {
    return sessionErrorResponse(error)
  }
}

/**
 * POST { ciphertext, mail?: { to, text } }: the asker replies. Full session
 * only: a reply speaks as the asker and can send an email. `mail` is sent
 * exactly when the opened answer has an address; it is used for that one send
 * and dropped. A refused email deletes the stored reply again.
 */
export async function POST(request: Request, ctx: Ctx) {
  if (!isSameOrigin(request)) return json({ error: "forbidden" }, 403)
  try {
    const { user } = await requireFullSession(request.headers)
    const { id } = await ctx.params
    const limited = limitReply(user.id)
    if (!limited.allowed) return tooMany(limited)
    const body = await readJson(request, 48 * 1024)
    if (!body) return badRequest()
    const ciphertext = parseThreadCiphertext(body.ciphertext)
    if (!ciphertext) return badRequest()
    let mail: { to: string; text: string; mailKey: unknown } | null = null
    if (body.mail !== undefined && body.mail !== null) {
      const m = body.mail
      if (typeof m !== "object" || Array.isArray(m)) return badRequest()
      const { to, text, m: mailKey } = m as Record<string, unknown>
      const parsedText = parseMailText(text)
      if (
        typeof to !== "string" ||
        to.length > CAPS.email ||
        !SAFE_EMAIL.test(to) ||
        parsedText === null
      )
        return badRequest()
      mail = { to, text: parsedText, mailKey }
    }

    const result = await postReply(user, id, {
      ciphertext,
      mail,
      mailLimit: () => limitReplyMail(user.id, id),
    })
    if (!result.ok) {
      if (result.status === 429) return tooMany(result.limit)
      return json({ error: result.error }, result.status)
    }
    await recordAskerEvent(request.headers, "reply_sent")
    return json(
      { id: result.id, createdAt: result.createdAt, mailed: result.mailed },
      201,
    )
  } catch (error) {
    return sessionErrorResponse(error)
  }
}
