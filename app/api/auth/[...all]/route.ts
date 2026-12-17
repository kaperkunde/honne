import { toNextJsHandler } from "better-auth/next-js"
import { isSameOrigin } from "@kaperkunde/security"

import { getAuth } from "@/lib/auth"
import { isAllowedAuthPath } from "@/lib/auth-paths"
import { cleanEmail } from "@/lib/account/validate"
import { json } from "@/lib/http"
import { limitAuth, tooMany } from "@/lib/limits"

export const dynamic = "force-dynamic"

async function handle(request: Request, method: "GET" | "POST") {
  const path = new URL(request.url).pathname.replace(/^\/api\/auth/, "")
  if (!isAllowedAuthPath(method, path)) return json({ error: "not_found" }, 404)

  if (method === "POST") {
    if (!isSameOrigin(request)) return json({ error: "forbidden" }, 403)
    if (path === "/sign-in/email" || path === "/request-password-reset") {
      let email: string | null = null
      try {
        const body = (await request.clone().json()) as { email?: unknown }
        email = cleanEmail(body.email)
      } catch {
        // Better Auth answers the malformed body.
      }
      const limited = limitAuth(request.headers, email ?? undefined)
      if (!limited.allowed) return tooMany(limited)
    }
  }

  const handler = toNextJsHandler(getAuth())
  return handler[method](request)
}

export const GET = (request: Request) => handle(request, "GET")
export const POST = (request: Request) => handle(request, "POST")
