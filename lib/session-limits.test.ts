import { beforeEach, describe, expect, it, vi } from "vitest"

const s = vi.hoisted(() => ({
  limited: true,
  signedIn: true,
  calls: [] as string[],
}))

vi.mock("@/lib/auth", () => ({
  getAuth: () => ({
    api: {
      getSession: async () =>
        s.signedIn
          ? {
              session: {
                id: "s1",
                token: "t",
                userId: "u1",
                expiresAt: new Date(Date.now() + 1e9),
                limited: s.limited,
              },
              user: {
                id: "u1",
                email: "kevin@example.com",
                emailVerified: true,
                name: "Kevin",
                keyEpoch: 2,
                notifyByEmail: true,
              },
            }
          : null,
    },
  }),
}))
vi.mock("@/lib/prisma", () => {
  const rec = (name: string) =>
    vi.fn(async () => (s.calls.push(name), { count: 1 }))
  const list = (name: string) => vi.fn(async () => (s.calls.push(name), []))
  const none = vi.fn(async () => (s.calls.push("find"), null))
  return {
    prisma: {
      user: {
        delete: rec("user.delete"),
        findUnique: none,
        update: rec("user.update"),
      },
      magicLink: { deleteMany: rec("magicLink.deleteMany") },
      question: {
        findFirst: vi.fn(
          async () => (
            s.calls.push("question.find"),
            { id: "q1", userId: "u1", status: "LIVE" }
          ),
        ),
        update: rec("question.update"),
        findMany: list("question.findMany"),
      },
      answer: {
        deleteMany: rec("answer.deleteMany"),
        findMany: list("answer.findMany"),
        count: rec("answer.count"),
      },
    },
  }
})

import { GET as exportGet } from "@/app/api/account/export/route"
import { POST as deletePost } from "@/app/api/account/delete/route"
import { PATCH as settingsPatch } from "@/app/api/account/settings/route"
import { DELETE as answerDelete } from "@/app/api/answers/[id]/route"
import { DELETE as legacyDelete } from "@/app/api/questions/[id]/answers/route"
import { POST as regenerate } from "@/app/api/questions/[id]/regenerate/route"
import { POST as status } from "@/app/api/questions/[id]/status/route"

const same = {
  "sec-fetch-site": "same-origin",
  "content-type": "application/json",
}
const req = (method: string, body?: unknown, url = "http://localhost:3000/x") =>
  new Request(url, {
    method,
    headers: same,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
const ctx = { params: Promise.resolve({ id: "q1" }) }

beforeEach(() => {
  s.limited = true
  s.signedIn = true
  s.calls = []
})

describe("a limited (magic-link) session", () => {
  it("cannot export or delete the account, or change settings", async () => {
    expect((await exportGet(req("GET"))).status).toBe(403)
    expect((await deletePost(req("POST"))).status).toBe(403)
    expect(
      (await settingsPatch(req("PATCH", { notifyByEmail: false }))).status,
    ).toBe(403)
    expect(s.calls).toEqual([])
  })

  it("cannot regenerate a link or bulk-delete old answers", async () => {
    expect((await regenerate(req("POST"), ctx)).status).toBe(403)
    expect(
      (
        await legacyDelete(
          req("DELETE", undefined, "http://localhost:3000/x?legacy=1"),
          ctx,
        )
      ).status,
    ).toBe(403)
    expect(s.calls).toEqual([])
  })

  it("can pause a question and delete one answer, but not resume", async () => {
    expect((await status(req("POST", { status: "PAUSED" }), ctx)).status).toBe(
      200,
    )
    expect((await status(req("POST", { status: "LIVE" }), ctx)).status).toBe(
      403,
    )
    expect(
      (
        await answerDelete(req("DELETE"), {
          params: Promise.resolve({ id: "a1" }),
        })
      ).status,
    ).toBe(200)
    expect(s.calls).toContain("question.update")
    expect(s.calls).toContain("answer.deleteMany")
  })
})

describe("a full session", () => {
  it("can export and delete the account", async () => {
    s.limited = false
    expect((await exportGet(req("GET"))).status).toBe(200)
    expect((await deletePost(req("POST"))).status).toBe(200)
    expect(s.calls).toContain("user.delete")
  })
})

describe("no session", () => {
  it("is refused with 401", async () => {
    s.signedIn = false
    expect((await exportGet(req("GET"))).status).toBe(401)
    expect((await deletePost(req("POST"))).status).toBe(401)
  })
})
