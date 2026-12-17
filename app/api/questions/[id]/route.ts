import { isSameOrigin } from "@kaperkunde/security"

import { badRequest, json, readJson } from "@/lib/http"
import { prisma } from "@/lib/prisma"
import { ownedQuestion } from "@/lib/questions/service"
import { cleanNote, cleanQuestion, isTone } from "@/lib/questions/validate"
import { recordAskerEvent } from "@/lib/stats"
import { requireFullSession, sessionErrorResponse } from "@/lib/session"

export const dynamic = "force-dynamic"
type Ctx = { params: Promise<{ id: string }> }

/** PATCH { text?, note?, requireName?, ogTone?, imageMode? } */
export async function PATCH(request: Request, ctx: Ctx) {
  if (!isSameOrigin(request)) return json({ error: "forbidden" }, 403)
  try {
    const { user } = await requireFullSession(request.headers)
    const { id } = await ctx.params
    const q = await ownedQuestion(user.id, id)
    if (!q) return json({ error: "not_found" }, 404)
    const body = await readJson(request)
    if (!body) return badRequest()

    const data: Record<string, unknown> = {}
    let imageChanged = false
    if (body.text !== undefined) {
      const text = cleanQuestion(body.text)
      if (!text) return badRequest()
      data.text = text
      imageChanged ||= text !== q.text
    }
    if (body.note !== undefined) {
      const note = cleanNote(body.note)
      if (note === undefined) return badRequest()
      data.note = note
    }
    if (body.requireName !== undefined) {
      if (typeof body.requireName !== "boolean") return badRequest()
      data.requireName = body.requireName
    }
    if (body.ogTone !== undefined) {
      if (!isTone(body.ogTone)) return badRequest()
      data.ogTone = body.ogTone
      imageChanged ||= body.ogTone !== q.ogTone
    }
    if (body.imageMode !== undefined) {
      if (body.imageMode !== "GENERATED" && body.imageMode !== "UPLOADED")
        return badRequest()
      if (body.imageMode === "UPLOADED") {
        const has = await prisma.questionImage.findUnique({
          where: { questionId: q.id },
          select: { questionId: true },
        })
        if (!has) return badRequest("no_image")
      }
      data.imageMode = body.imageMode
      imageChanged ||= body.imageMode !== q.imageMode
    }
    if (imageChanged) data.imageVersion = { increment: 1 }
    const updated = await prisma.question.update({ where: { id: q.id }, data })
    return json({ ok: true, imageVersion: updated.imageVersion })
  } catch (error) {
    return sessionErrorResponse(error)
  }
}

export async function DELETE(request: Request, ctx: Ctx) {
  if (!isSameOrigin(request)) return json({ error: "forbidden" }, 403)
  try {
    const { user } = await requireFullSession(request.headers)
    const { id } = await ctx.params
    const q = await ownedQuestion(user.id, id)
    if (!q) return json({ error: "not_found" }, 404)
    await prisma.question.delete({ where: { id: q.id } })
    await recordAskerEvent(request.headers, "question_deleted")
    return json({ ok: true })
  } catch (error) {
    return sessionErrorResponse(error)
  }
}
