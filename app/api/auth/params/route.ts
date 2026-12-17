import { isSameOrigin } from "@kaperkunde/security"

import { paramsLookup } from "@/lib/account/service"
import { paramsFor } from "@/lib/account/params"
import { cleanEmail } from "@/lib/account/validate"
import { badRequest, json, readJson } from "@/lib/http"
import { limitAuth, limitAuthEmail, tooMany } from "@/lib/limits"

export const dynamic = "force-dynamic"

/** POST { email } -> { salt, ops, mem }. A stable fake answer for unknown emails. */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return json({ error: "forbidden" }, 403)
  // Per client first, before the body is read at all.
  const perClient = limitAuth(request.headers)
  if (!perClient.allowed) return tooMany(perClient)
  const body = await readJson(request, 1024)
  const email = cleanEmail(body?.email)
  if (!email) return badRequest()
  const limited = limitAuthEmail(email)
  if (!limited.allowed) return tooMany(limited)
  const params = await paramsFor(
    process.env.HONNE_AUTH_SECRET ?? "",
    email,
    paramsLookup,
  )
  return json(params)
}
