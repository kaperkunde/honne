import { isSameOrigin } from "@kaperkunde/security"

import { badRequest, json, readJson } from "@/lib/http"
import { cleanNote, cleanQuestion, isTone } from "@/lib/questions/validate"
import { prisma } from "@/lib/prisma"
import { createQuestion, listQuestions } from "@/lib/questions/service"
import { recordAskerEvent, recordSignupStep } from "@/lib/stats"
import {
  requireFullSession,
  requireSession,
  sessionErrorResponse,
} from "@/lib/session"

export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  try {
    const { user } = await requireSession(request.headers)
    return json({ questions: await listQuestions(user.id, user.keyEpoch) })
  } catch (error) {
    return sessionErrorResponse(error)
  }
}

/** POST { text, note?, requireName?, ogTone? }: a new question with a fresh link. */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return json({ error: "forbidden" }, 403)
  try {
    const { user } = await requireFullSession(request.headers)
    const body = await readJson(request)
    const text = cleanQuestion(body?.text)
    const note = cleanNote(body?.note)
    if (!text || (note === undefined && body?.note !== undefined))
      return badRequest()
    if (body?.ogTone !== undefined && !isTone(body.ogTone)) return badRequest()
    const q = await createQuestion(user.id, {
      text,
      note: note ?? null,
      requireName: body?.requireName === true,
      ogTone: isTone(body?.ogTone) ? body.ogTone : "INDIGO",
    })
    await recordAskerEvent(request.headers, "question_created")
    if ((await prisma.question.count({ where: { userId: user.id } })) === 1)
      await recordSignupStep(request.headers, "first_question")
    return json({ id: q.id, slug: q.slug }, 201)
  } catch (error) {
    return sessionErrorResponse(error)
  }
}
