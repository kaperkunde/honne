import { currentKeyWire } from "@/lib/account/service"
import { json } from "@/lib/http"
import { requireSession, sessionErrorResponse } from "@/lib/session"

export const dynamic = "force-dynamic"

/** The signed-in user's current key row, for unlocking. Works for limited sessions too. */
export async function GET(request: Request) {
  try {
    const session = await requireSession(request.headers)
    const key = await currentKeyWire(session.user.id)
    return key ? json(key) : json({ error: "no_key" }, 404)
  } catch (error) {
    return sessionErrorResponse(error)
  }
}
