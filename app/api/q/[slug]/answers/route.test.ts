import { startStatsSink } from "@kaperkunde/stats/testing"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import {
  THREAD_DIR,
  deriveThread,
  dummyMailTag,
  loadSodium,
  newReplySecret,
  sealAnswer,
  sealThreadMessage,
  toB64,
} from "@/lib/crypto"

type Row = Record<string, unknown>
const db = vi.hoisted(() => ({
  question: null as Row | null,
  answers: [] as Row[],
  links: [] as Row[],
  writes: [] as unknown[],
}))
const mail = vi.hoisted(() => ({ send: vi.fn() }))
const fail = vi.hoisted(() => ({ unique: false }))

vi.mock("@/lib/prisma", () => ({
  prisma: {
    question: {
      findUnique: vi.fn(async ({ where }: { where: { slug: string } }) =>
        db.question && db.question.slug === where.slug ? db.question : null,
      ),
    },
    answer: {
      create: vi.fn(async (args: { data: Row }) => {
        if (fail.unique)
          throw Object.assign(new Error("dup"), { code: "P2002" })
        db.writes.push(args)
        const row = {
          id: `ans${db.answers.length + 1}`,
          createdAt: new Date("2026-12-17T14:32:07Z"),
          ...args.data,
        }
        db.answers.push(row)
        return { id: row.id, createdAt: row.createdAt }
      }),
      delete: vi.fn(async ({ where }: { where: { id: string } }) => {
        db.answers = db.answers.filter((a) => a.id !== where.id)
        return {}
      }),
    },
    magicLink: {
      create: vi.fn(async (args: { data: Row }) => {
        db.writes.push(args)
        db.links.push(args.data)
        return {}
      }),
    },
  },
}))
vi.mock("@/lib/email", () => ({ sendAnswerEmail: mail.send }))

import { getAnonStats, resetStats } from "@/lib/stats"

import { POST } from "./route"

const SLUG = "Tk3x9_aQ2m"
const IP = "203.0.113.9"
const AGENT = "SecretBrowser/9.9 (Private)"

function user(over: Row = {}) {
  return {
    email: "kevin@example.com",
    emailVerified: true,
    keyEpoch: 1,
    notifyByEmail: true,
    ...over,
  }
}

let pk: Uint8Array
async function ciphertext(
  text = "Honestly, more notice before deadlines move.",
) {
  const sodium = await loadSodium()
  return { sealed: toB64(sealAnswer(sodium, { q: "q1", text }, pk)), text }
}

function post(slug: string, body: unknown, ip = IP, agent = AGENT) {
  return POST(
    new Request(`http://localhost:3000/api/q/${slug}/answers`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "sec-fetch-site": "same-origin",
        host: "honne.kaperkun.de",
        "x-forwarded-for": ip,
        "user-agent": agent,
      },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ slug }) },
  )
}

beforeEach(async () => {
  const sodium = await loadSodium()
  pk = sodium.crypto_box_keypair().publicKey
  db.answers = []
  db.links = []
  db.writes = []
  mail.send.mockReset()
  mail.send.mockResolvedValue(undefined)
  db.question = {
    id: "q1",
    slug: SLUG,
    text: "What could I do better?",
    status: "LIVE",
    requireName: false,
    userId: "u1",
    createdAt: new Date("2026-12-01T09:15:22Z"),
    user: user(),
  }
})

// A fresh slug per test keeps the in-memory limits apart.
function fresh(n: string) {
  db.question = { ...db.question!, slug: n }
  return n
}

describe("POST /api/q/[slug]/answers", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    resetStats()
  })

  it("counts answer_sent with nothing attached: no visitor, address, country, referrer or attributes", async () => {
    const sink = await startStatsSink()
    vi.stubEnv("TOKENS_URL", sink.url)
    vi.stubEnv("TOKENS_APP_KEY", "test-key")
    vi.stubEnv("STATS_HMAC_SECRET", "test-secret")
    resetStats()
    const slug = fresh("AAAAAAAAA0")
    db.question!.user = user({ notifyByEmail: false })
    const { sealed } = await ciphertext()
    const res = await post(
      slug,
      { epoch: 1, ciphertext: sealed },
      IP,
      "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36",
    )
    expect(res.status).toBe(201)
    await getAnonStats().flush()
    const [event, ...rest] = await sink.waitForEvents(1)
    expect(rest).toEqual([])
    expect(event).toMatchObject({
      kind: "event",
      name: "answer_sent",
      path: "/q/[slug]",
    })
    expect(event.attrs).toBeUndefined()
    expect(event.visitor).toBeFalsy()
    expect(event.country).toBeUndefined()
    expect(event.referrerHost).toBeUndefined()
    expect(event.journey).toBeUndefined()
    const wire = JSON.stringify(event)
    for (const secret of [slug, IP, "ans1", "kevin@example.com", "q1"])
      expect(wire).not.toContain(secret)
    await sink.close()
  })

  it("stores only ciphertext and emails the answer in the same request", async () => {
    const slug = fresh("AAAAAAAAA1")
    const { sealed, text } = await ciphertext()
    const res = await post(slug, {
      epoch: 1,
      ciphertext: sealed,
      mail: { text, name: "Maya", email: "maya@example.com" },
    })
    expect(res.status).toBe(201)
    expect(db.answers).toHaveLength(1)
    const stored = Buffer.from(db.answers[0].ciphertext as Uint8Array)
    expect(stored.includes(Buffer.from(text))).toBe(false)
    expect(stored.includes(Buffer.from("Maya"))).toBe(false)
    expect(stored[0]).toBe(1)
    expect(mail.send).toHaveBeenCalledOnce()
    const sent = mail.send.mock.calls[0][0]
    expect(sent.to).toBe("kevin@example.com")
    expect(sent.mail).toEqual({ text, name: "Maya", email: "maya@example.com" })
    expect(sent.magicUrl).toMatch(/\/a\/ans1#t=[A-Za-z0-9_-]{43}$/)
    expect(db.links).toHaveLength(1)
    expect(sent.reportUrl).toContain("mailto:abuse@kaperkun.de")
  })

  it("refuses a stale epoch with 409 and the current one", async () => {
    const slug = fresh("AAAAAAAAA2")
    db.question!.user = user({ keyEpoch: 2 })
    const { sealed, text } = await ciphertext()
    const res = await post(slug, {
      epoch: 1,
      ciphertext: sealed,
      mail: { text },
    })
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: "stale", epoch: 2 })
    expect(db.answers).toHaveLength(0)
    expect(mail.send).not.toHaveBeenCalled()
  })

  it("answers 409 when the notification setting changed since the page loaded", async () => {
    const slug = fresh("AAAAAAAAA3")
    const { sealed } = await ciphertext()
    expect((await post(slug, { epoch: 1, ciphertext: sealed })).status).toBe(
      409,
    )
    db.question!.user = user({ notifyByEmail: false })
    const { sealed: s2, text } = await ciphertext()
    expect(
      (await post(slug, { epoch: 1, ciphertext: s2, mail: { text } })).status,
    ).toBe(409)
    expect(db.answers).toHaveLength(0)
  })

  it("stores with notifications off and sends no mail", async () => {
    const slug = fresh("AAAAAAAAA4")
    db.question!.user = user({ notifyByEmail: false })
    const { sealed } = await ciphertext()
    expect((await post(slug, { epoch: 1, ciphertext: sealed })).status).toBe(
      201,
    )
    expect(db.answers).toHaveLength(1)
    expect(mail.send).not.toHaveBeenCalled()
  })

  it("leaves no row when SMTP refuses", async () => {
    const slug = fresh("AAAAAAAAA5")
    mail.send.mockRejectedValue(new Error("550 refused"))
    const { sealed, text } = await ciphertext()
    const res = await post(slug, {
      epoch: 1,
      ciphertext: sealed,
      mail: { text },
    })
    expect(res.status).toBe(502)
    expect(await res.json()).toEqual({ error: "mail_failed" })
    expect(db.answers).toHaveLength(0)
  })

  it("refuses the sixth answer in 10 minutes from one address, and writes nothing about the address", async () => {
    const slug = fresh("AAAAAAAAA6")
    db.question!.user = user({ notifyByEmail: false })
    const { sealed } = await ciphertext()
    const codes: number[] = []
    for (let i = 0; i < 6; i++)
      codes.push((await post(slug, { epoch: 1, ciphertext: sealed })).status)
    expect(codes).toEqual([201, 201, 201, 201, 201, 429])
    expect(db.answers).toHaveLength(5)
    // Another address is not limited.
    expect(
      (await post(slug, { epoch: 1, ciphertext: sealed }, "198.51.100.77"))
        .status,
    ).toBe(201)
    const everything = JSON.stringify([db.writes, db.answers, db.links])
    expect(everything).not.toContain(IP)
    expect(everything).not.toContain("198.51.100")
    expect(everything).not.toContain(AGENT)
    const res = await post(slug, { epoch: 1, ciphertext: sealed })
    expect(res.headers.get("retry-after")).toMatch(/^\d+$/)
  })

  it("refuses answers to a paused link, an unverified owner and an unknown slug", async () => {
    const slug = fresh("AAAAAAAAA7")
    const { sealed, text } = await ciphertext()
    db.question!.status = "PAUSED"
    expect(
      (await post(slug, { epoch: 1, ciphertext: sealed, mail: { text } }))
        .status,
    ).toBe(404)
    db.question!.status = "LIVE"
    db.question!.user = user({ emailVerified: false })
    expect(
      (await post(slug, { epoch: 1, ciphertext: sealed, mail: { text } }))
        .status,
    ).toBe(404)
    expect(
      (await post("zzzzzzzzzz", { epoch: 1, ciphertext: sealed })).status,
    ).toBe(404)
    expect((await post("short", { epoch: 1, ciphertext: sealed })).status).toBe(
      404,
    )
    expect(db.answers).toHaveLength(0)
  })

  it("refuses an old link after the asker made a new one", async () => {
    const slug = fresh("AAAAAAAAA8")
    const { sealed, text } = await ciphertext()
    db.question!.slug = "BBBBBBBBB8" // regenerated
    const res = await post(slug, {
      epoch: 1,
      ciphertext: sealed,
      mail: { text },
    })
    expect(res.status).toBe(404)
  })

  it("enforces the caps and the wire format", async () => {
    const slug = fresh("AAAAAAAAA9")
    const { sealed, text } = await ciphertext()
    const bad = [
      { epoch: 1, ciphertext: "AAAA" },
      { epoch: 1, ciphertext: toB64(new Uint8Array(13 * 1024).fill(1)) },
      { epoch: 1, ciphertext: toB64(new Uint8Array(100).fill(9)) },
      { epoch: "1", ciphertext: sealed },
      { epoch: 1, ciphertext: sealed, mail: { text: "x".repeat(4001) } },
      { epoch: 1, ciphertext: sealed, mail: { text, name: "n".repeat(81) } },
      { epoch: 1, ciphertext: sealed, mail: { text, email: "not an email" } },
    ]
    for (const [i, b] of bad.entries())
      expect((await post(slug, b, `192.0.2.${i + 1}`)).status).toBe(400)
    expect(db.answers).toHaveLength(0)
  })

  it("enforces require-name against the mail copy", async () => {
    const slug = fresh("AAAAAAAAB1")
    db.question!.requireName = true
    const { sealed, text } = await ciphertext()
    const res = await post(slug, {
      epoch: 1,
      ciphertext: sealed,
      mail: { text },
    })
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: "name_required" })
    expect(
      (
        await post(slug, {
          epoch: 1,
          ciphertext: sealed,
          mail: { text, name: "Maya" },
        })
      ).status,
    ).toBe(201)
  })

  it("makes a reply thread with the answer and keeps the link secret out of the request", async () => {
    const slug = fresh("AAAAAAAAB2")
    const sodium = await loadSodium()
    const t = deriveThread(sodium, newReplySecret(sodium))
    const ownCopy = sealThreadMessage(sodium, t.key, THREAD_DIR.ownCopy, "mine")
    const { sealed, text } = await ciphertext()
    const body = {
      epoch: 1,
      ciphertext: sealed,
      mail: { text },
      reply: {
        lookupHash: toB64(t.lookupHash),
        ownCopy: toB64(ownCopy),
        mailTag: toB64(dummyMailTag(sodium)),
      },
    }
    const res = await post(slug, body)
    expect(res.status).toBe(201)
    const data = (db.writes[0] as { data: Row }).data
    const create = (data.thread as { create: Row }).create
    expect(Buffer.from(create.lookupHash as Uint8Array)).toEqual(
      Buffer.from(t.lookupHash),
    )
    expect(Buffer.from(create.ownCopy as Uint8Array)).toEqual(
      Buffer.from(ownCopy),
    )
    // The thread key and the lookup token are in no part of the request.
    const wire = JSON.stringify(body)
    expect(wire).not.toContain(toB64(t.key))
    expect(wire).not.toContain(toB64(t.lookup))
    // The mail copy still has exactly the old keys.
    expect(Object.keys(mail.send.mock.calls[0][0].mail)).toEqual(["text"])
    expect(JSON.stringify(mail.send.mock.calls[0][0])).not.toContain(
      toB64(t.key),
    )
  })

  it("makes no thread without a reply field", async () => {
    const slug = fresh("AAAAAAAAB3")
    db.question!.user = user({ notifyByEmail: false })
    const { sealed } = await ciphertext()
    expect((await post(slug, { epoch: 1, ciphertext: sealed })).status).toBe(
      201,
    )
    expect((db.writes[0] as { data: Row }).data.thread).toBeUndefined()
  })

  it("refuses a malformed reply, and a repeated lookup hash", async () => {
    const slug = fresh("AAAAAAAAB4")
    db.question!.user = user({ notifyByEmail: false })
    const sodium = await loadSodium()
    const t = deriveThread(sodium, newReplySecret(sodium))
    const good = sealThreadMessage(sodium, t.key, THREAD_DIR.ownCopy, "mine")
    const { sealed } = await ciphertext()
    const lookupHash = toB64(t.lookupHash)
    const mailTag = toB64(dummyMailTag(sodium))
    const bad = [
      { lookupHash, ownCopy: "AAAA", mailTag },
      { lookupHash: "short", ownCopy: toB64(good), mailTag },
      { lookupHash: toB64(new Uint8Array(33)), ownCopy: toB64(good), mailTag },
      {
        lookupHash,
        ownCopy: toB64(Uint8Array.of(1, ...good.slice(1))),
        mailTag,
      },
      { lookupHash, ownCopy: toB64(good.slice(0, 200)), mailTag },
      { lookupHash, ownCopy: toB64(good) },
      { lookupHash, ownCopy: toB64(good), mailTag: "short" },
      { lookupHash, ownCopy: toB64(good), mailTag: toB64(new Uint8Array(33)) },
      "x",
      [],
    ]
    for (const [i, reply] of bad.entries())
      expect(
        (
          await post(
            slug,
            { epoch: 1, ciphertext: sealed, reply },
            `192.0.2.${i + 20}`,
          )
        ).status,
      ).toBe(400)
    expect(db.answers).toHaveLength(0)
    fail.unique = true
    const dup = await post(
      slug,
      {
        epoch: 1,
        ciphertext: sealed,
        reply: { lookupHash, ownCopy: toB64(good), mailTag },
      },
      "192.0.2.99",
    )
    fail.unique = false
    expect(dup.status).toBe(400)
  })

  it("removes the thread with the answer when SMTP refuses", async () => {
    const slug = fresh("AAAAAAAAB5")
    mail.send.mockRejectedValue(new Error("550 refused"))
    const sodium = await loadSodium()
    const t = deriveThread(sodium, newReplySecret(sodium))
    const own = sealThreadMessage(sodium, t.key, THREAD_DIR.ownCopy, "mine")
    const { sealed, text } = await ciphertext()
    const res = await post(slug, {
      epoch: 1,
      ciphertext: sealed,
      mail: { text },
      reply: {
        lookupHash: toB64(t.lookupHash),
        ownCopy: toB64(own),
        mailTag: toB64(dummyMailTag(sodium)),
      },
    })
    expect(res.status).toBe(502)
    expect(db.answers).toHaveLength(0)
  })

  it("rejects a cross-site post", async () => {
    const res = await POST(
      new Request("http://localhost:3000/x", {
        method: "POST",
        headers: { "sec-fetch-site": "cross-site" },
        body: "{}",
      }),
      { params: Promise.resolve({ slug: SLUG }) },
    )
    expect(res.status).toBe(403)
  })
})
