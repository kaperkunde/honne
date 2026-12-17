/**
 * Runs against a real MySQL or MariaDB with the migrations applied:
 *   TEST_DATABASE_URL=mysql://user:pass@127.0.0.1:3306/honne pnpm test
 * Skipped when TEST_DATABASE_URL is not set (the unit run has no database);
 * CI sets it from its MySQL service.
 */
import { randomBytes } from "node:crypto"

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import { loadSodium, sealAnswer, toB64 } from "@/lib/crypto"

const url = process.env.TEST_DATABASE_URL
const mail = vi.hoisted(() => ({ send: vi.fn() }))
vi.mock("@/lib/email", () => ({ sendAnswerEmail: mail.send }))

type Prisma = typeof import("@/lib/prisma").prisma
let prisma: Prisma
let POST: typeof import("@/app/api/q/[slug]/answers/route").POST
let listQuestions: typeof import("@/lib/questions/service").listQuestions

const tag = randomBytes(4).toString("hex")
const userId = `db-user-${tag}`
const slug = randomBytes(8).toString("base64url").slice(0, 10)
let pk: Uint8Array
let ip = 0

const post = (body: unknown, s = slug) =>
  POST(
    new Request(`http://localhost:3000/api/q/${s}/answers`, {
      method: "POST",
      headers: {
        "sec-fetch-site": "same-origin",
        "content-type": "application/json",
        "x-forwarded-for": `10.9.${tag.length}.${++ip}`,
      },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ slug: s }) },
  )

describe.skipIf(!url)("answer path against a real database", () => {
  let questionId: string
  beforeAll(async () => {
    process.env.DATABASE_URL = url
    ;({ prisma } = await import("@/lib/prisma"))
    ;({ POST } = await import("@/app/api/q/[slug]/answers/route"))
    ;({ listQuestions } = await import("@/lib/questions/service"))
    const sodium = await loadSodium()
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
    const q = await prisma.question.create({
      data: { userId, slug, text: "What could I do better?" },
    })
    questionId = q.id
  })
  afterAll(async () => {
    await prisma?.user.deleteMany({ where: { id: userId } })
  })

  it("has no IP, user agent, name or email column on Answer", async () => {
    const cols = (
      await prisma.$queryRaw<{ COLUMN_NAME: string }[]>`
      SELECT COLUMN_NAME FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'Answer'`
    )
      .map((c) => c.COLUMN_NAME)
      .sort()
    expect(cols).toEqual([
      "ciphertext",
      "createdAt",
      "id",
      "keyEpoch",
      "questionId",
      "readAt",
      "userId",
    ])
  })

  it("keeps slugs case-sensitive", async () => {
    const swapped = slug.replace(/[a-z]/i, (c) =>
      c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase(),
    )
    expect(swapped).not.toBe(slug)
    expect(
      await prisma.question.findUnique({ where: { slug: swapped } }),
    ).toBeNull()
    expect((await prisma.question.findUnique({ where: { slug } }))?.id).toBe(
      questionId,
    )
  })

  it("stores sealed bytes only, mails once, and records the magic link by hash", async () => {
    mail.send.mockReset().mockResolvedValue(undefined)
    const sodium = await loadSodium()
    const text = `Plain words nobody else may read ${tag}`
    const sealed = toB64(sealAnswer(sodium, { q: questionId, text }, pk))
    const res = await post({
      epoch: 2,
      ciphertext: sealed,
      mail: { text, name: "Maya" },
    })
    expect(res.status).toBe(201)
    const rows = await prisma.answer.findMany({ where: { questionId } })
    expect(rows).toHaveLength(1)
    expect(Buffer.from(rows[0].ciphertext).includes(Buffer.from(text))).toBe(
      false,
    )
    expect(Buffer.from(rows[0].ciphertext).includes(Buffer.from("Maya"))).toBe(
      false,
    )
    expect(rows[0].keyEpoch).toBe(2)
    expect(mail.send).toHaveBeenCalledOnce()
    const token = /#t=([A-Za-z0-9_-]{43})$/.exec(
      mail.send.mock.calls[0][0].magicUrl,
    )![1]
    const links = await prisma.magicLink.findMany({ where: { userId } })
    expect(links).toHaveLength(1)
    expect(Buffer.from(links[0].tokenHash).includes(Buffer.from(token))).toBe(
      false,
    )
  })

  it("answers 409 for a stale epoch and stores nothing", async () => {
    const before = await prisma.answer.count({ where: { questionId } })
    const sealed = toB64(
      sealAnswer(await loadSodium(), { q: questionId, text: "late" }, pk),
    )
    expect(
      (await post({ epoch: 1, ciphertext: sealed, mail: { text: "late" } }))
        .status,
    ).toBe(409)
    expect(await prisma.answer.count({ where: { questionId } })).toBe(before)
  })

  it("leaves no row when SMTP refuses", async () => {
    mail.send.mockReset().mockRejectedValue(new Error("550"))
    const before = await prisma.answer.count({ where: { questionId } })
    const sealed = toB64(
      sealAnswer(await loadSodium(), { q: questionId, text: "x" }, pk),
    )
    expect(
      (await post({ epoch: 2, ciphertext: sealed, mail: { text: "x" } }))
        .status,
    ).toBe(502)
    expect(await prisma.answer.count({ where: { questionId } })).toBe(before)
  })

  it("stops answers to a paused link", async () => {
    await prisma.question.update({
      where: { id: questionId },
      data: { status: "PAUSED" },
    })
    const sealed = toB64(
      sealAnswer(await loadSodium(), { q: questionId, text: "x" }, pk),
    )
    expect(
      (await post({ epoch: 2, ciphertext: sealed, mail: { text: "x" } }))
        .status,
    ).toBe(404)
    await prisma.question.update({
      where: { id: questionId },
      data: { status: "LIVE" },
    })
  })

  it("counts answers and unread per question, and removes everything with the account", async () => {
    await prisma.answer.create({
      data: {
        questionId,
        userId,
        keyEpoch: 1,
        ciphertext: new Uint8Array([1, 2, 3]),
      },
    })
    const [q] = await listQuestions(userId)
    expect(q.answers).toBe(2)
    expect(q.unread).toBe(2)
    expect(q.lastAnswerAt).not.toBeNull()
    await prisma.user.delete({ where: { id: userId } })
    expect(await prisma.answer.count({ where: { questionId } })).toBe(0)
    expect(await prisma.question.count({ where: { userId } })).toBe(0)
    expect(await prisma.magicLink.count({ where: { userId } })).toBe(0)
  })
})
