import "server-only"

import type { Person } from "@kaperkunde/kaido"
import { createReportRoute } from "@kaperkunde/kaido/route"

import { ipHash } from "@/lib/limits"
import { getSession } from "@/lib/session"
import { templatePath } from "@/lib/stats/paths"

import { linkCodes } from "./codes"
import { getKaido } from "./kaido"

/** A report must get through while the database, and with it the session, is away. */
const SESSION_WAIT_MS = 3000

async function who(request: Request): Promise<Person | null> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const found = await Promise.race([
    getSession(request.headers).catch(() => null),
    new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), SESSION_WAIT_MS)
    }),
  ])
  clearTimeout(timer)
  return found
    ? {
        kind: "account",
        id: found.user.id,
        email: found.user.email,
        emailConfirmed: found.user.emailVerified,
      }
    : null
}

type Handlers = ReturnType<typeof createReportRoute>
let handlers: Handlers | undefined

function getHandlers(): Handlers {
  handlers ??= createReportRoute({
    kaido: getKaido(),
    who,
    // The kind of page only ("/q/[slug]"), and nothing for an unknown address.
    page: (path) => templatePath(path) ?? undefined,
    hide: (_request, body) => linkCodes(body.text),
  })
  return handlers
}

/** For tests. */
export function resetReportRoute(): void {
  handlers = undefined
}

/**
 * The same request with the client's address scrambled (lib/limits): the
 * package counts reports per address and tells visitors apart by it, and
 * neither needs the real one.
 */
function scrambled(request: Request): Request {
  const headers = new Headers(request.headers)
  headers.set("x-forwarded-for", ipHash(request.headers))
  headers.delete("x-real-ip")
  return new Request(request, { headers })
}

export const reportStatus = (request: Request) =>
  getHandlers().GET(scrambled(request))

export const takeReport = (request: Request) =>
  getHandlers().POST(scrambled(request))
