import { isSameOrigin } from "@kaperkunde/security"

import { fromB64, toB64 } from "@/lib/crypto/encoding"
import { badRequest, json, readJson } from "@/lib/http"
import { prisma } from "@/lib/prisma"
import {
  requireFullSession,
  requireSession,
  sessionErrorResponse,
} from "@/lib/session"

export const dynamic = "force-dynamic"

/** Notification switch and the sealed word filter (the server cannot read the words). */
export async function GET(request: Request) {
  try {
    const { user } = await requireSession(request.headers)
    const row = await prisma.user.findUnique({
      where: { id: user.id },
      select: { notifyByEmail: true, wordFilter: true },
    })
    if (!row) return json({ error: "not_found" }, 404)
    return json({
      notifyByEmail: row.notifyByEmail,
      wordFilter: row.wordFilter ? toB64(new Uint8Array(row.wordFilter)) : null,
    })
  } catch (error) {
    return sessionErrorResponse(error)
  }
}

/** PATCH { notifyByEmail?: boolean, wordFilter?: base64url | null } */
export async function PATCH(request: Request) {
  if (!isSameOrigin(request)) return json({ error: "forbidden" }, 403)
  try {
    const { user } = await requireFullSession(request.headers)
    const body = await readJson(request, 16 * 1024)
    if (!body) return badRequest()
    const data: {
      notifyByEmail?: boolean
      wordFilter?: Uint8Array<ArrayBuffer> | null
    } = {}
    if (body.notifyByEmail !== undefined) {
      if (typeof body.notifyByEmail !== "boolean") return badRequest()
      data.notifyByEmail = body.notifyByEmail
    }
    if (body.wordFilter !== undefined) {
      if (body.wordFilter === null) data.wordFilter = null
      else if (
        typeof body.wordFilter === "string" &&
        body.wordFilter.length <= 8192
      ) {
        try {
          const bytes = fromB64(body.wordFilter)
          if (bytes.length < 2 || bytes[0] !== 0x01) return badRequest()
          data.wordFilter = new Uint8Array(bytes)
        } catch {
          return badRequest()
        }
      } else return badRequest()
    }
    if (Object.keys(data).length === 0) return badRequest()
    await prisma.user.update({ where: { id: user.id }, data })
    return json({ ok: true })
  } catch (error) {
    return sessionErrorResponse(error)
  }
}
