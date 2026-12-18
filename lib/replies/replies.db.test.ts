/**
 * Runs against a real MySQL or MariaDB with the migrations applied:
 *   TEST_DATABASE_URL=mysql://user:pass@127.0.0.1:3306/honne pnpm test
 * Skipped when TEST_DATABASE_URL is not set; CI sets it from its MySQL service.
 */
import { randomBytes } from "node:crypto"

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import {
  THREAD_DIR,
  deriveMailKey,
  deriveThread,
  dummyMailTag,
  mailTag,
  loadSodium,
  newReplySecret,
  openThreadMessage,
  sealAnswer,
  sealThreadMessage,
  toB64,
  type Sodium,
} from "@/lib/crypto"
import { CAPS } from "@/lib/limits"

const url = process.env.TEST_DATABASE_URL
const mail = vi.hoisted(() => ({
  answer: vi.fn(),
  followup: vi.fn(),
  reply: vi.fn(),
}))
const cap = vi.hoisted(() => ({ followupMailAllowed: true }))
vi.mock("@/lib/limits", async (orig) => ({
  ...(await orig<typeof import("@/lib/limits")>()),
  limitFollowupMail: () => ({
    allowed: cap.followupMailAllowed,
    retryAfterMs: 1000,
  }),
}))
vi.mock("@/lib/email", () => ({
  sendAnswerEmail: mail.answer,
  sendFollowupEmail: mail.followup,
  sendReplyEmail: mail.reply,
}))

type Prisma = typeof import("@/lib/prisma").prisma
let prisma: Prisma
let answersPost: typeof import("@/app/api/q/[slug]/answers/route").POST
let openPost: typeof import("@/app/api/r/open/route").POST
let messagesPost: typeof import("@/app/api/r/messages/route").POST
let endPost: typeof import("@/app/api/r/end/route").POST
let service: typeof import("@/lib/replies/service")
let sodium: Sodium

const tag = randomBytes(4).toString("hex")
const userId = `db-reply-${tag}`
const slug = randomBytes(8).toString("base64url").slice(0, 10)
let pk: Uint8Array
let questionId: string
let n = 0

const headers = () => ({
  "sec-fetch-site": "same-origin",
  "content-type": "application/json",
  "x-forwarded-for": `10.8.${Math.floor(++n / 250)}.${n % 250}`,
})
const call = <T extends (r: Request, c?: never) => Promise<Response>>(
  route: T,
  path: string,
  body: unknown,
) =>
  route(
    new Request(`http://localhost:3000${path}`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify(body),
    }),
  )

/** An answer with a thread, made through the real route. Returns what the answerer's browser holds. */
async function makeThread(notify = true, address?: string) {
  await prisma.user.update({
    where: { id: userId },
    data: { notifyByEmail: notify },
  })
  const secret = newReplySecret(sodium)
  const t = deriveThread(sodium, secret)
  const text = `Honest words ${randomBytes(4).toString("hex")}`
  const res = await answersPost(
    new Request(`http://localhost:3000/api/q/${slug}/answers`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({
        epoch: 2,
        ciphertext: toB64(
          sealAnswer(
            sodium,
            { q: questionId, text, reply: { k: toB64(t.key) } },
            pk,
          ),
        ),
        ...(notify ? { mail: { text } } : {}),
        reply: {
          lookupHash: toB64(t.lookupHash),
          ownCopy: toB64(
            sealThreadMessage(sodium, t.key, THREAD_DIR.ownCopy, text),
          ),
          mailTag: toB64(
            address
              ? mailTag(sodium, deriveMailKey(sodium, t.key), address)
              : dummyMailTag(sodium),
          ),
        },
      }),
    }),
    { params: Promise.resolve({ slug }) },
  )
  expect(res.status).toBe(201)
  const thread = await prisma.replyThread.findUnique({
    where: { lookupHash: new Uint8Array(t.lookupHash) },
  })
  return { t, text, answerId: thread!.answerId, lookup: toB64(t.lookup) }
}

const asker = { id: userId, keyEpoch: 2, name: "Kevin", emailVerified: true }
const mk = (t: ReturnType<typeof deriveThread>) =>
  toB64(deriveMailKey(sodium, t.key))
const allow = () => ({ allowed: true, retryAfterMs: 0 })

const follow = (
  t: ReturnType<typeof deriveThread>,
  lookup: string,
  text = "more",
) => ({
  lookup,
  ciphertext: toB64(
    sealThreadMessage(sodium, t.key, THREAD_DIR.answerer, text),
  ),
})

describe.skipIf(!url)("reply threads against a real database", () => {
  beforeAll(async () => {
    process.env.DATABASE_URL = url
    ;({ prisma } = await import("@/lib/prisma"))
    ;({ POST: answersPost } = await import("@/app/api/q/[slug]/answers/route"))
    ;({ POST: openPost } = await import("@/app/api/r/open/route"))
    ;({ POST: messagesPost } = await import("@/app/api/r/messages/route"))
    ;({ POST: endPost } = await import("@/app/api/r/end/route"))
    service = await import("@/lib/replies/service")
    sodium = await loadSodium()
    pk = sodium.crypto_box_keypair().publicKey
    await prisma.user.create({
      data: {
        id: userId,
        email: `${tag}@example.com`,
        emailVerified: true,
        name: "Kevin",
        keyEpoch: 2,
        notifyByEmail: true,
      },
    })
    await prisma.userKey.createMany({
      data: [1, 2].map((epoch) => ({
        userId,
        epoch,
        publicKey: new Uint8Array(pk),
        wrappedSecretKey: new Uint8Array(48),
        wrapNonce: new Uint8Array(24),
        kdfSalt: new Uint8Array(16),
        kdfOps: 3,
        kdfMemKib: 65536,
      })),
    })
    questionId = (
      await prisma.question.create({
        data: { userId, slug, text: "What could I do better?" },
      })
    ).id
  })
  afterAll(async () => {
    await prisma?.user.deleteMany({ where: { id: userId } })
  })

  it("has no IP, user agent, name or email column on the new tables", async () => {
    const columns = async (table: string) =>
      (
        await prisma.$queryRaw<{ COLUMN_NAME: string }[]>`
        SELECT COLUMN_NAME FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${table}`
      )
        .map((c) => c.COLUMN_NAME)
        .sort()
    expect(await columns("ReplyThread")).toEqual([
      "answerId",
      "closedAt",
      "endedBySender",
      "lookupHash",
      "mailTag",
      "ownCopy",
    ])
    expect(await columns("ReplyMessage")).toEqual([
      "answerId",
      "ciphertext",
      "createdAt",
      "fromAsker",
      "id",
      "readAt",
    ])
  })

  it("creates the thread with the answer and stores neither the secret nor the key", async () => {
    mail.answer.mockReset().mockResolvedValue(undefined)
    const { t, text, answerId } = await makeThread()
    const thread = await prisma.replyThread.findUnique({
      where: { answerId },
    })
    expect(thread).not.toBeNull()
    expect(Buffer.from(thread!.lookupHash)).toEqual(Buffer.from(t.lookupHash))
    expect(Buffer.from(thread!.ownCopy).includes(Buffer.from(text))).toBe(false)
    expect(Buffer.from(thread!.ownCopy).includes(Buffer.from(t.key))).toBe(
      false,
    )
    expect(
      Buffer.from(thread!.lookupHash).includes(Buffer.from(t.lookup)),
    ).toBe(false)
    expect(thread!.closedAt).toBeNull()
    expect(thread!.endedBySender).toBe(false)
    expect(JSON.stringify(mail.answer.mock.calls[0][0])).not.toContain(
      toB64(t.key),
    )
  })

  it("opens by lookup, with the answerer's own copy, and 404s for an unknown or malformed lookup", async () => {
    mail.answer.mockResolvedValue(undefined)
    const { t, text, lookup, answerId } = await makeThread()
    const res = await call(openPost, "/api/r/open", { lookup })
    expect(res.status).toBe(200)
    const view = await res.json()
    expect(view).toMatchObject({
      answerId,
      state: "open",
      notify: true,
      question: { askerName: "Kevin" },
      messages: [],
    })
    expect(
      openThreadMessage(
        sodium,
        t.key,
        THREAD_DIR.ownCopy,
        Buffer.from(view.ownCopy, "base64url"),
      ),
    ).toBe(text)
    const unknown = toB64(sodium.randombytes_buf(32))
    expect(
      (await call(openPost, "/api/r/open", { lookup: unknown })).status,
    ).toBe(404)
    expect(
      (await call(openPost, "/api/r/open", { lookup: "nope" })).status,
    ).toBe(404)
  })

  it("stores a follow-up as ciphertext and emails it when notifications are on", async () => {
    mail.answer.mockResolvedValue(undefined)
    mail.followup.mockReset().mockResolvedValue(undefined)
    const { t, lookup, answerId } = await makeThread()
    const res = await call(messagesPost, "/api/r/messages", {
      ...follow(t, lookup, "Thanks, one more thing"),
      mail: { text: "Thanks, one more thing" },
    })
    expect(res.status).toBe(201)
    const rows = await prisma.replyMessage.findMany({ where: { answerId } })
    expect(rows).toHaveLength(1)
    expect(rows[0].fromAsker).toBe(false)
    expect(rows[0].readAt).toBeNull()
    expect(
      Buffer.from(rows[0].ciphertext).includes(Buffer.from("one more thing")),
    ).toBe(false)
    expect(
      openThreadMessage(
        sodium,
        t.key,
        THREAD_DIR.answerer,
        new Uint8Array(rows[0].ciphertext),
      ),
    ).toBe("Thanks, one more thing")
    expect(mail.followup).toHaveBeenCalledOnce()
    expect(mail.followup.mock.calls[0][0].magicUrl).toMatch(/\/a\/.+#t=/)
    const opened = await (
      await call(openPost, "/api/r/open", { lookup })
    ).json()
    expect(opened.messages).toHaveLength(1)
    expect(opened.messages[0]).not.toHaveProperty("readAt")
  })

  it("answers 409 stale when the mail field does not match the asker's setting", async () => {
    mail.answer.mockResolvedValue(undefined)
    const { t, lookup, answerId } = await makeThread()
    const res = await call(messagesPost, "/api/r/messages", follow(t, lookup))
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: "stale", notify: true })
    expect(await prisma.replyMessage.count({ where: { answerId } })).toBe(0)
  })

  it("deletes the message when the email is refused", async () => {
    mail.answer.mockResolvedValue(undefined)
    mail.followup.mockReset().mockRejectedValue(new Error("550"))
    const { t, lookup, answerId } = await makeThread()
    const res = await call(messagesPost, "/api/r/messages", {
      ...follow(t, lookup),
      mail: { text: "more" },
    })
    expect(res.status).toBe(502)
    expect(await res.json()).toEqual({ error: "mail_failed" })
    expect(await prisma.replyMessage.count({ where: { answerId } })).toBe(0)
  })

  it("refuses follow-ups on a paused question, and takes them again when it is live", async () => {
    const { t, lookup, answerId } = await makeThread(false)
    await prisma.question.update({
      where: { id: questionId },
      data: { status: "PAUSED" },
    })
    const res = await call(messagesPost, "/api/r/messages", follow(t, lookup))
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: "paused" })
    const view = await (await call(openPost, "/api/r/open", { lookup })).json()
    expect(view.state).toBe("paused")
    await prisma.question.update({
      where: { id: questionId },
      data: { status: "LIVE" },
    })
    expect(
      (await call(messagesPost, "/api/r/messages", follow(t, lookup))).status,
    ).toBe(201)
    expect(await prisma.replyMessage.count({ where: { answerId } })).toBe(1)
  })

  it("refuses follow-ups once the asker closed the thread, and lets the asker reopen", async () => {
    const { t, lookup, answerId } = await makeThread(false)
    expect(await service.setThreadClosed(userId, answerId, true)).toBe("ok")
    const res = await call(messagesPost, "/api/r/messages", follow(t, lookup))
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: "closed" })
    expect(await service.setThreadClosed(userId, answerId, false)).toBe("ok")
    expect(
      (await call(messagesPost, "/api/r/messages", follow(t, lookup))).status,
    ).toBe(201)
  })

  it("lets the answerer end a thread, and the asker cannot reopen it", async () => {
    const { t, lookup, answerId } = await makeThread(false)
    expect((await call(endPost, "/api/r/end", { lookup })).status).toBe(200)
    const view = await (await call(openPost, "/api/r/open", { lookup })).json()
    expect(view.state).toBe("ended")
    expect(await service.setThreadClosed(userId, answerId, false)).toBe("ended")
    const res = await call(messagesPost, "/api/r/messages", follow(t, lookup))
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: "ended" })
    expect(await service.setThreadClosed(userId, answerId, true)).toBe("ok")
    const row = await prisma.replyThread.findUnique({ where: { answerId } })
    expect(row!.endedBySender).toBe(true)
    expect(row!.closedAt).not.toBeNull()
  })

  it("stops at the message cap", async () => {
    const { t, lookup, answerId } = await makeThread(false)
    await prisma.replyMessage.createMany({
      data: Array.from({ length: CAPS.threadMessages }, () => ({
        answerId,
        fromAsker: true,
        ciphertext: new Uint8Array([2, 1]),
      })),
    })
    const res = await call(messagesPost, "/api/r/messages", follow(t, lookup))
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: "thread_full" })
  })

  it("makes the thread unreadable for the answerer's asker after a reset and refuses posts", async () => {
    const { t, lookup, answerId } = await makeThread(false)
    await prisma.answer.update({
      where: { id: answerId },
      data: { keyEpoch: 1 },
    })
    const view = await (await call(openPost, "/api/r/open", { lookup })).json()
    expect(view.state).toBe("unreadable")
    const res = await call(messagesPost, "/api/r/messages", follow(t, lookup))
    expect(await res.json()).toEqual({ error: "unreadable" })
    const asker = await service.askerThreadView(
      { id: userId, keyEpoch: 2 },
      answerId,
    )
    expect(asker).toMatchObject({
      allowed: true,
      readable: false,
      messages: [],
    })
  })

  it("stores the asker's reply, counts unread follow-ups, and marks them read", async () => {
    mail.answer.mockResolvedValue(undefined)
    mail.reply.mockReset().mockResolvedValue(undefined)
    const { t, lookup, answerId } = await makeThread(false, "maya@example.com")
    const reply = await service.postReply(asker, answerId, {
      ciphertext: sealThreadMessage(sodium, t.key, THREAD_DIR.asker, "hello"),
      mail: { to: "Maya@example.com", text: "hello", mailKey: mk(t) },
      mailLimit: () => ({ allowed: true, retryAfterMs: 0 }),
    })
    expect(reply).toMatchObject({ ok: true, mailed: true })
    expect(mail.reply).toHaveBeenCalledOnce()
    expect(JSON.stringify(mail.reply.mock.calls[0][0])).not.toContain("#k=")
    await call(messagesPost, "/api/r/messages", follow(t, lookup))
    const sums = await service.replySummaries(userId, [answerId])
    expect(sums.get(answerId)).toEqual({ allowed: true, unread: 1 })
    const [q] = await (
      await import("@/lib/questions/service")
    ).listQuestions(userId, 2)
    expect(q.unreadReplies).toBeGreaterThanOrEqual(1)
    await service.markRepliesRead(userId, answerId)
    expect(
      (await service.replySummaries(userId, [answerId])).get(answerId),
    ).toEqual({ allowed: true, unread: 0 })
    // Someone else's user id sees nothing.
    expect(
      await service.askerThreadView({ id: "other", keyEpoch: 2 }, answerId),
    ).toBeNull()
  })

  it("emails a reply only to the address the answerer typed", async () => {
    mail.answer.mockResolvedValue(undefined)
    mail.reply.mockReset().mockResolvedValue(undefined)
    const withMail = await makeThread(false, "maya@example.com")
    const send = (t: ReturnType<typeof deriveThread>, id: string, to: string) =>
      service.postReply(asker, id, {
        ciphertext: sealThreadMessage(sodium, t.key, THREAD_DIR.asker, "hi"),
        mail: { to, text: "hi", mailKey: mk(t) },
        mailLimit: allow,
      })
    expect(
      await send(withMail.t, withMail.answerId, "victim@example.com"),
    ).toMatchObject({ ok: false, status: 400 })
    // A thread whose answerer left no address has a random tag: no address matches.
    const none = await makeThread(false)
    expect(await send(none.t, none.answerId, "maya@example.com")).toMatchObject(
      {
        ok: false,
        status: 400,
      },
    )
    expect(mail.reply).not.toHaveBeenCalled()
    expect(
      await prisma.replyMessage.count({
        where: { answerId: { in: [withMail.answerId, none.answerId] } },
      }),
    ).toBe(0)
    // Without the key, even the right address is refused.
    expect(
      await service.postReply(asker, withMail.answerId, {
        ciphertext: sealThreadMessage(
          sodium,
          withMail.t.key,
          THREAD_DIR.asker,
          "hi",
        ),
        mail: { to: "maya@example.com", text: "hi", mailKey: undefined },
        mailLimit: allow,
      }),
    ).toMatchObject({ ok: false, status: 400 })
  })

  it("refuses a reply while the asker's email is not verified", async () => {
    mail.answer.mockResolvedValue(undefined)
    const { t, answerId } = await makeThread(false)
    const result = await service.postReply(
      { ...asker, emailVerified: false },
      answerId,
      {
        ciphertext: sealThreadMessage(sodium, t.key, THREAD_DIR.asker, "hi"),
        mail: null,
        mailLimit: allow,
      },
    )
    expect(result).toMatchObject({
      ok: false,
      status: 409,
      error: "unverified",
    })
  })

  it("stores a follow-up but sends no email once the notification budget is used", async () => {
    mail.answer.mockResolvedValue(undefined)
    mail.followup.mockReset().mockResolvedValue(undefined)
    const { t, lookup, answerId } = await makeThread(true)
    cap.followupMailAllowed = false
    try {
      const res = await call(messagesPost, "/api/r/messages", {
        ...follow(t, lookup),
        mail: { text: "more" },
      })
      expect(res.status).toBe(201)
    } finally {
      cap.followupMailAllowed = true
    }
    expect(mail.followup).not.toHaveBeenCalled()
    expect(await prisma.replyMessage.count({ where: { answerId } })).toBe(1)
  })

  it("ids of messages carry no timestamp, and the open view carries no question link", async () => {
    mail.answer.mockResolvedValue(undefined)
    const { t, lookup, answerId } = await makeThread(false)
    await call(messagesPost, "/api/r/messages", follow(t, lookup))
    const [row] = await prisma.replyMessage.findMany({ where: { answerId } })
    expect(row.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    )
    const view = await (await call(openPost, "/api/r/open", { lookup })).json()
    expect(view.question).not.toHaveProperty("slug")
    expect(JSON.stringify(view)).not.toContain(slug)
  })

  it("deletes the asker's reply when the email is refused", async () => {
    mail.answer.mockResolvedValue(undefined)
    mail.reply.mockReset().mockRejectedValue(new Error("550"))
    const { t, answerId } = await makeThread(false, "maya@example.com")
    const result = await service.postReply(asker, answerId, {
      ciphertext: sealThreadMessage(sodium, t.key, THREAD_DIR.asker, "hello"),
      mail: { to: "maya@example.com", text: "hello", mailKey: mk(t) },
      mailLimit: () => ({ allowed: true, retryAfterMs: 0 }),
    })
    expect(result).toMatchObject({ ok: false, status: 502 })
    expect(await prisma.replyMessage.count({ where: { answerId } })).toBe(0)
  })

  it("removes the thread and its messages with the answer, and everything with the account", async () => {
    mail.answer.mockResolvedValue(undefined)
    const { t, lookup, answerId } = await makeThread(false)
    await call(messagesPost, "/api/r/messages", follow(t, lookup))
    expect(await prisma.replyMessage.count({ where: { answerId } })).toBe(1)
    await prisma.answer.delete({ where: { id: answerId } })
    expect(await prisma.replyThread.count({ where: { answerId } })).toBe(0)
    expect(await prisma.replyMessage.count({ where: { answerId } })).toBe(0)
    expect((await call(openPost, "/api/r/open", { lookup })).status).toBe(404)

    const again = await makeThread(false)
    await call(messagesPost, "/api/r/messages", follow(again.t, again.lookup))
    await prisma.user.delete({ where: { id: userId } })
    expect(
      await prisma.replyThread.count({ where: { answerId: again.answerId } }),
    ).toBe(0)
    expect(
      await prisma.replyMessage.count({ where: { answerId: again.answerId } }),
    ).toBe(0)
  })
})
