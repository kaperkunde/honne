import "server-only"

import { isUniqueViolation } from "@kaperkunde/next-kit/prisma"

import { fromB64 } from "@/lib/crypto/encoding"
import { WIRE_VERSION } from "@/lib/crypto/seal"
import { sendAnswerEmail, type AnswerMail } from "@/lib/email"
import { issueMagicLink } from "@/lib/magic"
import { CAPS } from "@/lib/limits"
import { SAFE_EMAIL } from "@/lib/crypto/seal"
import { prisma } from "@/lib/prisma"
import { reportNotSaved } from "@/lib/problems/failures"
import { parseThreadCiphertext } from "@/lib/replies/rules"
import { answerReportUrl } from "@/lib/report"
import { getAbuseEmail, getSiteUrl } from "@/lib/site"

const EMAIL = SAFE_EMAIL

/** Sent when the answerer ticked "Allow replies": the hash of their lookup token and their own encrypted copy. */
export type ReplyStart = {
  lookupHash: Uint8Array
  ownCopy: Uint8Array
  mailTag: Uint8Array
}

export type Submission = {
  epoch: number
  ciphertext: Uint8Array
  mail: AnswerMail | null
  reply: ReplyStart | null
}

/** `{ lookupHash, ownCopy }` or null when absent; `false` when present but malformed. */
function parseReply(value: unknown): ReplyStart | null | false {
  if (value === undefined || value === null) return null
  if (typeof value !== "object" || Array.isArray(value)) return false
  const r = value as Record<string, unknown>
  if (typeof r.lookupHash !== "string" || r.lookupHash.length !== 43)
    return false
  let lookupHash: Uint8Array
  try {
    lookupHash = fromB64(r.lookupHash)
  } catch {
    return false
  }
  if (lookupHash.length !== 32) return false
  const ownCopy = parseThreadCiphertext(r.ownCopy)
  if (!ownCopy) return false
  if (typeof r.mailTag !== "string" || r.mailTag.length !== 43) return false
  let mailTag: Uint8Array
  try {
    mailTag = fromB64(r.mailTag)
  } catch {
    return false
  }
  return mailTag.length === 32 ? { lookupHash, ownCopy, mailTag } : false
}

/** Reads the body of an answer post, or null when anything is malformed or over a cap. */
export function parseSubmission(
  body: Record<string, unknown> | null,
): Submission | null {
  if (!body) return null
  const { epoch, ciphertext, mail, reply } = body
  if (!Number.isInteger(epoch) || (epoch as number) < 1) return null
  if (
    typeof ciphertext !== "string" ||
    ciphertext.length > Math.ceil((CAPS.ciphertextBytes * 4) / 3) + 4
  )
    return null
  let bytes: Uint8Array
  try {
    bytes = fromB64(ciphertext)
  } catch {
    return null
  }
  if (bytes.length < 2 || bytes.length > CAPS.ciphertextBytes) return null
  if (bytes[0] !== WIRE_VERSION) return null

  const parsedReply = parseReply(reply)
  if (parsedReply === false) return null

  let parsed: AnswerMail | null = null
  if (mail !== undefined && mail !== null) {
    if (typeof mail !== "object" || Array.isArray(mail)) return null
    const m = mail as Record<string, unknown>
    if (
      typeof m.text !== "string" ||
      m.text.trim() === "" ||
      m.text.length > CAPS.answerText
    )
      return null
    const name = m.name ?? undefined
    const email = m.email ?? undefined
    if (
      name !== undefined &&
      (typeof name !== "string" || name.length > CAPS.name)
    )
      return null
    if (
      email !== undefined &&
      (typeof email !== "string" ||
        email.length > CAPS.email ||
        !EMAIL.test(email))
    )
      return null
    parsed = {
      text: m.text,
      ...(name?.trim() ? { name: name.trim() } : {}),
      ...(email?.trim() ? { email: email.trim() } : {}),
    }
  }
  return {
    epoch: epoch as number,
    ciphertext: bytes,
    mail: parsed,
    reply: parsedReply,
  }
}

export type SubmitResult =
  | { ok: true; id: string; replyLink: boolean }
  | { ok: false; status: 404 | 409 | 400 | 502; error: string; epoch?: number }

/**
 * Stores one sealed answer (and its reply thread, when the answerer allowed replies) and, when notifications are on, emails it in the
 * same request. If the mail is refused the row is deleted again: an answer is
 * never kept without its email when notifications are on. Nothing about the
 * request (body, address, agent) is written or logged here.
 */
export async function submitAnswer(
  slug: string,
  sub: Submission,
): Promise<SubmitResult> {
  const question = await prisma.question.findUnique({
    where: { slug },
    select: {
      id: true,
      slug: true,
      text: true,
      status: true,
      requireName: true,
      userId: true,
      createdAt: true,
      user: {
        select: {
          email: true,
          emailVerified: true,
          keyEpoch: true,
          notifyByEmail: true,
        },
      },
    },
  })
  if (!question || question.status !== "LIVE" || !question.user.emailVerified) {
    return { ok: false, status: 404, error: "not_found" }
  }
  const { user } = question
  // The asker rotated their key (or switched notifications) since the page loaded: re-fetch and re-seal.
  if (sub.epoch !== user.keyEpoch) {
    return { ok: false, status: 409, error: "stale", epoch: user.keyEpoch }
  }
  if (user.notifyByEmail !== (sub.mail !== null)) {
    return { ok: false, status: 409, error: "stale", epoch: user.keyEpoch }
  }
  if (question.requireName && sub.mail && !sub.mail.name) {
    return { ok: false, status: 400, error: "name_required" }
  }

  let row: { id: string; createdAt: Date }
  try {
    row = await prisma.answer.create({
      data: {
        questionId: question.id,
        userId: question.userId,
        keyEpoch: sub.epoch,
        ciphertext: new Uint8Array(sub.ciphertext),
        ...(sub.reply
          ? {
              thread: {
                create: {
                  lookupHash: new Uint8Array(sub.reply.lookupHash),
                  ownCopy: new Uint8Array(sub.reply.ownCopy),
                  mailTag: new Uint8Array(sub.reply.mailTag),
                },
              },
            }
          : {}),
      },
      select: { id: true, createdAt: true },
    })
  } catch (error) {
    // Two answers with the same reply link secret: refuse, never merge threads.
    if (sub.reply && isUniqueViolation(error))
      return { ok: false, status: 400, error: "bad_request" }
    reportNotSaved(error)
    throw error
  }

  if (sub.mail) {
    try {
      const magicUrl = await issueMagicLink(question.userId, row.id)
      await sendAnswerEmail({
        to: user.email,
        question: question.text.replace(/\*/g, ""),
        slug: question.slug,
        answerId: row.id,
        receivedAt: row.createdAt,
        magicUrl,
        reportUrl: answerReportUrl({
          to: getAbuseEmail(),
          siteUrl: getSiteUrl(),
          answerId: row.id,
          slug: question.slug,
          createdAt: row.createdAt,
        }),
        mail: sub.mail,
      })
    } catch (error) {
      // Only its code is looked at: the error could carry the message text.
      reportNotSaved(error)
      // The thread goes with the answer (cascade).
      await prisma.answer.delete({ where: { id: row.id } }).catch(() => {})
      return { ok: false, status: 502, error: "mail_failed" }
    }
  }
  return { ok: true, id: row.id, replyLink: sub.reply !== null }
}
