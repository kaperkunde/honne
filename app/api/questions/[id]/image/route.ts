import { isSameOrigin } from "@kaperkunde/security"

import { json } from "@/lib/http"
import { prisma } from "@/lib/prisma"
import {
  ImageError,
  MAX_UPLOAD_BYTES,
  reencodeUpload,
} from "@/lib/questions/image"
import { ownedQuestion } from "@/lib/questions/service"
import { requireFullSession, sessionErrorResponse } from "@/lib/session"

export const dynamic = "force-dynamic"
type Ctx = { params: Promise<{ id: string }> }

/** PUT raw PNG or JPG bytes (under 2 MB): stored re-encoded as a 1200x630 JPEG. */
export async function PUT(request: Request, ctx: Ctx) {
  if (!isSameOrigin(request)) return json({ error: "forbidden" }, 403)
  try {
    const { user } = await requireFullSession(request.headers)
    const { id } = await ctx.params
    const q = await ownedQuestion(user.id, id)
    if (!q) return json({ error: "not_found" }, 404)
    const declared = Number(request.headers.get("content-length") ?? 0)
    if (declared > MAX_UPLOAD_BYTES) return json({ error: "too_big" }, 413)
    const bytes = new Uint8Array(await request.arrayBuffer())
    let jpeg: Buffer
    try {
      jpeg = await reencodeUpload(bytes)
    } catch (error) {
      if (error instanceof ImageError)
        return json({ error: error.code }, error.code === "too_big" ? 413 : 400)
      throw error
    }
    await prisma.questionImage.upsert({
      where: { questionId: q.id },
      create: {
        questionId: q.id,
        mime: "image/jpeg",
        bytes: new Uint8Array(jpeg),
      },
      update: { mime: "image/jpeg", bytes: new Uint8Array(jpeg) },
    })
    const updated = await prisma.question.update({
      where: { id: q.id },
      data: { imageMode: "UPLOADED", imageVersion: { increment: 1 } },
    })
    return json({ ok: true, imageVersion: updated.imageVersion })
  } catch (error) {
    return sessionErrorResponse(error)
  }
}

/** DELETE: back to the made image. */
export async function DELETE(request: Request, ctx: Ctx) {
  if (!isSameOrigin(request)) return json({ error: "forbidden" }, 403)
  try {
    const { user } = await requireFullSession(request.headers)
    const { id } = await ctx.params
    const q = await ownedQuestion(user.id, id)
    if (!q) return json({ error: "not_found" }, 404)
    await prisma.questionImage.deleteMany({ where: { questionId: q.id } })
    const updated = await prisma.question.update({
      where: { id: q.id },
      data: { imageMode: "GENERATED", imageVersion: { increment: 1 } },
    })
    return json({ ok: true, imageVersion: updated.imageVersion })
  } catch (error) {
    return sessionErrorResponse(error)
  }
}
