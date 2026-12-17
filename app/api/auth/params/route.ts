import { isSameOrigin } from "@kaperkunde/security"

import { paramsLookup } from "@/lib/account/service"
import { paramsFor } from "@/lib/account/params"
import { cleanEmail } from "@/lib/account/validate"
import { badRequest, json, readJson } from "@/lib/http"
import { limitAuth, tooMany } from "@/lib/limits"

export const dynamic = "force-dynamic"

/** POST { email } -> { salt, ops, mem }. A stable fake answer for unknown emails. */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return json({ error: "forbidden" }, 403)
  const body = await readJson(request, 1024)
  const email = cleanEmail(body?.email)
  if (!email) return badRequest()
  const limited = limitAuth(request.headers, email)
  if (!limited.allowed) return tooMany(limited)
  const params = await paramsFor(
    process.env.HONNE_AUTH_SECRET ?? "",
    email,
    paramsLookup,
  )
  return json(params)
}
