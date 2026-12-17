import { isSameOrigin } from "@kaperkunde/security"

import { getAuth } from "@/lib/auth"
import { badRequest, json, readJson, str } from "@/lib/http"
import { limitMagic, tooMany } from "@/lib/limits"

export const dynamic = "force-dynamic"

/**
 * POST { token }. The page script read the token from the URL fragment
 * (`#t=...`) and posts it here in the body, so it never appears in a request
 * URL, an access log or a Referer. Sets a limited session and answers with the
 * answer id.
 */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return json({ error: "forbidden" }, 403)
  const limited = limitMagic(request.headers)
  if (!limited.allowed) return tooMany(limited)
  const body = await readJson(request, 1024)
  const token = str(body?.token, 100)
  if (!token) return badRequest()
  try {
    const response = await getAuth().api.redeemMagicLink({
      body: { token },
      headers: request.headers,
      asResponse: true,
    })
    const result = (await response.json()) as {
      answerId: string
      limited: boolean
    }
    const headers = new Headers(response.headers)
    headers.set("Cache-Control", "no-store")
    headers.set("Content-Type", "application/json")
    return new Response(JSON.stringify(result), { status: 200, headers })
  } catch {
    return json({ error: "invalid_link" }, 400)
  }
}
