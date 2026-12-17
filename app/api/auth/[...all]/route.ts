import { toNextJsHandler } from "better-auth/next-js"
import { isSameOrigin } from "@kaperkunde/security"

import { getAuth } from "@/lib/auth"
import { isAllowedAuthPath } from "@/lib/auth-paths"
import { cleanEmail } from "@/lib/account/validate"
import { json, readBodyText } from "@/lib/http"
import { limitAuth, limitAuthEmail, tooMany } from "@/lib/limits"

export const dynamic = "force-dynamic"

const AUTH_BODY_MAX = 16 * 1024
/** Paths that mail someone or check a password for an address: limited per email too. */
const EMAIL_PATHS = new Set([
  "/sign-in/email",
  "/request-password-reset",
  "/send-verification-email",
])

async function handle(request: Request, method: "GET" | "POST") {
  const path = new URL(request.url).pathname.replace(/^\/api\/auth/, "")
  if (!isAllowedAuthPath(method, path)) return json({ error: "not_found" }, 404)

  // Per client, before any body is read; and the bodies Better Auth gets are
  // small (a passkey assertion is the biggest), so a size cap applies too.
  if (path !== "/get-session") {
    const perClient = limitAuth(request.headers)
    if (!perClient.allowed) return tooMany(perClient)
  }

  let body: string | null = null
  if (method === "POST") {
    if (!isSameOrigin(request)) return json({ error: "forbidden" }, 403)
    const text = await readBodyText(request, AUTH_BODY_MAX)
    if (text === null) return json({ error: "too_big" }, 413)
    body = text
    if (EMAIL_PATHS.has(path)) {
      let email: string | null = null
      try {
        email = cleanEmail((JSON.parse(text) as { email?: unknown }).email)
      } catch {
        // Better Auth answers the malformed body.
      }
      if (email) {
        const limited = limitAuthEmail(email)
        if (!limited.allowed) return tooMany(limited)
      }
    }
  }

  const handler = toNextJsHandler(getAuth())
  // The body was read once above; hand Better Auth a request holding it.
  const forward =
    body === null
      ? request
      : new Request(request.url, {
          method: request.method,
          headers: request.headers,
          body,
        })
  return handler[method](forward)
}

export const GET = (request: Request) => handle(request, "GET")
export const POST = (request: Request) => handle(request, "POST")
