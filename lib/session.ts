import "server-only"

import { headers as nextHeaders } from "next/headers"
import { redirect } from "next/navigation"

import { getAuth } from "@/lib/auth"
import { json } from "@/lib/http"

export type AppSession = {
  session: {
    id: string
    token: string
    userId: string
    expiresAt: Date
    /** True for magic-link sessions until the password elevates them. */
    limited: boolean
  }
  user: {
    id: string
    email: string
    emailVerified: boolean
    name: string
    keyEpoch: number
    notifyByEmail: boolean
  }
}

export class SessionError extends Error {
  constructor(
    readonly code: "unauthenticated" | "limited",
    readonly status: 401 | 403,
  ) {
    super(code)
    this.name = "SessionError"
  }
}

/** The signed-in session, or null. Pass `headers` in a route handler; pages omit it. */
export async function getSession(
  headers?: Headers,
): Promise<AppSession | null> {
  const result = await getAuth().api.getSession({
    headers: headers ?? (await nextHeaders()),
  })
  if (!result) return null
  const { session, user } = result as unknown as {
    session: Record<string, unknown>
    user: Record<string, unknown>
  }
  return {
    session: {
      id: String(session.id),
      token: String(session.token),
      userId: String(session.userId),
      expiresAt: new Date(session.expiresAt as string | Date),
      limited: session.limited === true,
    },
    user: {
      id: String(user.id),
      email: String(user.email),
      emailVerified: user.emailVerified === true,
      name: typeof user.name === "string" ? user.name : "",
      keyEpoch: typeof user.keyEpoch === "number" ? user.keyEpoch : 1,
      notifyByEmail: user.notifyByEmail !== false,
    },
  }
}

/** Any session, limited or not. Throws SessionError(401) when there is none. */
export async function requireSession(headers?: Headers): Promise<AppSession> {
  const s = await getSession(headers)
  if (!s) throw new SessionError("unauthenticated", 401)
  return s
}

/** A session that is not limited. Throws 401 with none, 403 for a magic-link session. */
export async function requireFullSession(
  headers?: Headers,
): Promise<AppSession> {
  const s = await requireSession(headers)
  if (s.session.limited) throw new SessionError("limited", 403)
  return s
}

/** For route handlers: a SessionError becomes its JSON response; anything else is rethrown. */
export function sessionErrorResponse(error: unknown): Response {
  if (error instanceof SessionError) {
    return json({ error: error.code }, error.status)
  }
  throw error
}

/** For pages: no session goes to sign-in, a limited one stays (pages show the locked card). */
export async function pageSession(next = "/dashboard"): Promise<AppSession> {
  const s = await getSession()
  if (!s) redirect(`/sign-in?next=${encodeURIComponent(next)}`)
  return s
}
