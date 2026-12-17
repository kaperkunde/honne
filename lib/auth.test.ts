import { memoryAdapter } from "better-auth/adapters/memory"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { buildAuth, type Auth } from "@/lib/auth"
import type { MagicLinkRow } from "@/lib/auth-plugins"
import { hashMagicToken, magicUrl, newMagicToken } from "@/lib/magic-token"

let auth: Auth
vi.mock("@/lib/auth", async (importActual) => {
  const actual = await importActual<typeof import("@/lib/auth")>()
  return { ...actual, getAuth: () => auth }
})

const SITE = "http://localhost:3000"
const AUTH_KEY = "bf1usn136RbF6iFKzWWjlaJQz0SO-HEC9knVsgZVLUs"

type Db = Record<string, Record<string, unknown>[]>
let db: Db
let links: Map<string, MagicLinkRow>

beforeEach(() => {
  db = { user: [], session: [], account: [], verification: [], passkey: [] }
  links = new Map()
  auth = buildAuth({
    database: memoryAdapter(db),
    magic: {
      async findByHash(hash) {
        return links.get(hash.toString("hex")) ?? null
      },
    },
    siteUrl: SITE,
    secret: "test-secret-test-secret-test-secret-12",
    sendVerification: async () => {},
    sendReset: async () => {},
  })
})

async function makeUser(email = "kevin@example.com") {
  const ctx = await auth.$context
  const user = await ctx.internalAdapter.createUser(
    {
      email,
      name: "Kevin",
      emailVerified: true,
    },
    { method: "email-password" },
  )
  await ctx.internalAdapter.linkAccount({
    userId: user.id,
    providerId: "credential",
    accountId: user.id,
    password: await ctx.password.hash(AUTH_KEY),
  })
  return user
}

function cookieFrom(res: Response): Headers {
  const set = res.headers.getSetCookie().map((c) => c.split(";")[0])
  return new Headers({ cookie: set.join("; ") })
}

async function magicSession(
  userId: string,
  answerId = "ans1",
  headers?: Headers,
) {
  const token = newMagicToken()
  links.set(hashMagicToken(token)!.toString("hex"), {
    userId,
    answerId,
    expiresAt: new Date(Date.now() + 86_400_000),
  })
  const res = await auth.api.redeemMagicLink({
    body: { token },
    headers: headers ?? new Headers(),
    asResponse: true,
  })
  return { res, token }
}

describe("sessions", () => {
  it("a password sign-in with the authKey is a full session of 180 days", async () => {
    await makeUser()
    const res = await auth.api.signInEmail({
      body: { email: "kevin@example.com", password: AUTH_KEY },
      asResponse: true,
    })
    expect(res.status).toBe(200)
    const row = db.session[0]
    expect(row.limited).toBeFalsy()
    const days =
      (new Date(row.expiresAt as Date).getTime() - Date.now()) / 86_400_000
    expect(days).toBeGreaterThan(179)
    expect(days).toBeLessThan(181)
  })

  it("rejects the wrong authKey", async () => {
    await makeUser()
    await expect(
      auth.api.signInEmail({
        body: {
          email: "kevin@example.com",
          password: AUTH_KEY.replace("b", "c"),
        },
      }),
    ).rejects.toThrow()
  })

  it("keeps no IP address and no user agent with a session", async () => {
    await makeUser()
    await auth.api.signInEmail({
      body: { email: "kevin@example.com", password: AUTH_KEY },
      headers: new Headers({
        "user-agent": "TestBrowser/1.0",
        "x-forwarded-for": "203.0.113.9",
      }),
      asResponse: true,
    })
    const row = db.session[0]
    expect(row.ipAddress ?? null).toBeNull()
    expect(row.userAgent ?? null).toBeNull()
    expect(JSON.stringify(db.session)).not.toContain("203.0.113.9")
    expect(JSON.stringify(db.session)).not.toContain("TestBrowser")
  })
})

describe("requireSession / requireFullSession", () => {
  it("refuses a limited (magic-link) session for full-session work", async () => {
    const user = await makeUser()
    const { res } = await magicSession(user.id)
    expect(res.status).toBe(200)
    const headers = cookieFrom(res)
    const { requireFullSession, requireSession, SessionError } =
      await import("@/lib/session")

    const s = await requireSession(headers)
    expect(s.session.limited).toBe(true)
    expect(s.user.id).toBe(user.id)

    await expect(requireFullSession(headers)).rejects.toBeInstanceOf(
      SessionError,
    )
    await expect(requireFullSession(headers)).rejects.toMatchObject({
      code: "limited",
      status: 403,
    })
  })

  it("accepts the same session once elevated", async () => {
    const user = await makeUser()
    const { res } = await magicSession(user.id)
    const headers = cookieFrom(res)
    db.session[0].limited = false // what POST /api/session/elevate does
    const { requireFullSession } = await import("@/lib/session")
    const s = await requireFullSession(headers)
    expect(s.session.limited).toBe(false)
  })

  it("answers 401 without any session", async () => {
    const { requireSession } = await import("@/lib/session")
    await expect(requireSession(new Headers())).rejects.toMatchObject({
      code: "unauthenticated",
      status: 401,
    })
  })

  it("a magic link does not downgrade someone already signed in in full", async () => {
    const user = await makeUser()
    const signIn = await auth.api.signInEmail({
      body: { email: "kevin@example.com", password: AUTH_KEY },
      asResponse: true,
    })
    const headers = cookieFrom(signIn)
    const { res } = await magicSession(user.id, "ans1", headers)
    expect((await res.json()) as { limited: boolean }).toMatchObject({
      limited: false,
    })
    expect(db.session).toHaveLength(1)
    const { requireFullSession } = await import("@/lib/session")
    await expect(requireFullSession(headers)).resolves.toBeTruthy()
  })
})

describe("magic links", () => {
  it("rejects an unknown, malformed or expired token", async () => {
    const user = await makeUser()
    await expect(
      auth.api.redeemMagicLink({
        body: { token: newMagicToken() },
        headers: new Headers(),
      }),
    ).rejects.toThrow()
    await expect(
      auth.api.redeemMagicLink({
        body: { token: "short" },
        headers: new Headers(),
      }),
    ).rejects.toThrow()
    const token = newMagicToken()
    links.set(hashMagicToken(token)!.toString("hex"), {
      userId: user.id,
      answerId: "a",
      expiresAt: new Date(Date.now() - 1000),
    })
    await expect(
      auth.api.redeemMagicLink({ body: { token }, headers: new Headers() }),
    ).rejects.toThrow()
  })

  it("is reusable inside its window", async () => {
    const user = await makeUser()
    const { token } = await magicSession(user.id)
    const again = await auth.api.redeemMagicLink({
      body: { token },
      headers: new Headers(),
      asResponse: true,
    })
    expect(again.status).toBe(200)
  })

  it("keeps the token in the URL fragment, never in a request URL", () => {
    const token = newMagicToken()
    const url = magicUrl(SITE, "ans123", token)
    expect(url).toBe(`${SITE}/a/ans123#t=${token}`)
    const parsed = new URL(url)
    // What a browser sends to the server is origin + path + query: no fragment.
    const requestTarget = parsed.pathname + parsed.search
    expect(requestTarget).toBe("/a/ans123")
    expect(requestTarget).not.toContain(token)
    expect(parsed.hash).toBe(`#t=${token}`)
  })

  it("stores only a SHA-256 of the token", () => {
    const token = newMagicToken()
    const hash = hashMagicToken(token)!
    expect(hash).toHaveLength(32)
    expect(hash.toString("hex")).not.toContain(
      Buffer.from(token, "base64url").toString("hex"),
    )
    expect(hashMagicToken("nope")).toBeNull()
  })
})
