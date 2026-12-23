import "server-only"

import { toB64 } from "@/lib/crypto/encoding"
import { sendFollowupEmail, sendReplyEmail } from "@/lib/email"
import { CAPS, limitFollowupMail, type LimitResult } from "@/lib/limits"
import { issueMagicLink } from "@/lib/magic"
import { prisma } from "@/lib/prisma"
import { reportNotSaved } from "@/lib/problems/failures"
import { answerReportUrl, replyReportUrl } from "@/lib/report"
import { getAbuseEmail, getSiteUrl } from "@/lib/site"

import {
  hashLookup,
  mailTagMatches,
  threadState,
  type ThreadState,
} from "./rules"

export * from "./rules"

/** A thread as the answerer's calls see it: found by the hash of their lookup token. */
const threadInclude = {
  answer: {
    select: {
      id: true,
      userId: true,
      keyEpoch: true,
      createdAt: true,
      questionId: true,
      question: { select: { text: true, slug: true, status: true } },
      user: {
        select: {
          name: true,
          email: true,
          emailVerified: true,
          keyEpoch: true,
          notifyByEmail: true,
        },
      },
    },
  },
} as const

export type LoadedThread = NonNullable<Awaited<ReturnType<typeof loadThread>>>

async function loadThread(where: { lookupHash: Uint8Array }) {
  return prisma.replyThread.findUnique({
    where: { lookupHash: new Uint8Array(where.lookupHash) },
    include: threadInclude,
  })
}

/** The thread for a lookup token, or null when it is malformed or unknown. */
export async function findThread(token: unknown): Promise<LoadedThread | null> {
  const hash = hashLookup(token)
  if (!hash) return null
  return loadThread({ lookupHash: hash })
}

export function stateOf(thread: LoadedThread): ThreadState {
  const { answer } = thread
  return threadState({
    answerKeyEpoch: answer.keyEpoch,
    userKeyEpoch: answer.user.keyEpoch,
    endedBySender: thread.endedBySender,
    closedAt: thread.closedAt,
    questionLive: answer.question.status === "LIVE",
    ownerVerified: answer.user.emailVerified,
  })
}

const byTime = [{ createdAt: "asc" }, { id: "asc" }] as const

/**
 * What /r shows: the question, the answerer's own copy, every message oldest
 * first and the state. Whether the asker has opened a message is never
 * returned here.
 */
export async function openThreadView(thread: LoadedThread) {
  const messages = await prisma.replyMessage.findMany({
    where: { answerId: thread.answerId },
    orderBy: [...byTime],
    select: { id: true, fromAsker: true, createdAt: true, ciphertext: true },
  })
  const { answer } = thread
  return {
    answerId: thread.answerId,
    sentAt: answer.createdAt.toISOString(),
    // No slug: a thread must not hand its holder the question's current link.
    question: {
      text: answer.question.text,
      askerName: answer.user.name.trim(),
    },
    state: stateOf(thread),
    notify: answer.user.notifyByEmail,
    ownCopy: toB64(new Uint8Array(thread.ownCopy)),
    messages: messages.map((m) => ({
      id: m.id,
      fromAsker: m.fromAsker,
      createdAt: m.createdAt.toISOString(),
      ciphertext: toB64(new Uint8Array(m.ciphertext)),
    })),
  }
}

/** Stores one sealed message; one that could not be stored is reported (lib/problems). */
async function createMessage(data: {
  answerId: string
  fromAsker: boolean
  ciphertext: Uint8Array<ArrayBuffer>
}): Promise<{ id: string; createdAt: Date }> {
  try {
    return await prisma.replyMessage.create({
      data,
      select: { id: true, createdAt: true },
    })
  } catch (error) {
    reportNotSaved(error)
    throw error
  }
}

export type FollowupResult =
  | { ok: true; id: string; createdAt: string }
  | {
      ok: false
      status: 409 | 502
      error: string
      notify?: boolean
    }

/**
 * The answerer's follow-up. Refused unless the thread is open; refused when
 * the browser's idea of "notifications on" is out of date (it re-reads and
 * tries again). If the asker has notifications on, the text is emailed in the
 * same request and the row is deleted again when the mail fails, so a
 * follow-up is never kept without the mail it was promised. The mail error is
 * dropped: it could carry the text.
 */
export async function postFollowup(
  thread: LoadedThread,
  input: { ciphertext: Uint8Array; mailText: string | null },
): Promise<FollowupResult> {
  const state = stateOf(thread)
  if (state !== "open") return { ok: false, status: 409, error: state }
  const { answer } = thread
  if (answer.user.notifyByEmail !== (input.mailText !== null)) {
    return {
      ok: false,
      status: 409,
      error: "stale",
      notify: answer.user.notifyByEmail,
    }
  }
  const count = await prisma.replyMessage.count({
    where: { answerId: thread.answerId },
  })
  if (count >= CAPS.threadMessages)
    return { ok: false, status: 409, error: "thread_full" }

  const row = await createMessage({
    answerId: thread.answerId,
    fromAsker: false,
    ciphertext: new Uint8Array(input.ciphertext),
  })
  // Follow-ups always store; only the notification email is capped, per
  // question and per asker, so a flood cannot become a mail flood.
  if (input.mailText !== null && followupMailAllowed(thread)) {
    try {
      const magicUrl = await issueMagicLink(answer.userId, thread.answerId)
      await sendFollowupEmail({
        to: answer.user.email,
        question: answer.question.text.replace(/\*/g, ""),
        slug: answer.question.slug,
        answerId: thread.answerId,
        receivedAt: row.createdAt,
        magicUrl,
        reportUrl: answerReportUrl({
          to: getAbuseEmail(),
          siteUrl: getSiteUrl(),
          answerId: thread.answerId,
          slug: answer.question.slug,
          createdAt: row.createdAt,
        }),
        text: input.mailText,
      })
    } catch (error) {
      reportNotSaved(error)
      await prisma.replyMessage
        .delete({ where: { id: row.id } })
        .catch(() => {})
      return { ok: false, status: 502, error: "mail_failed" }
    }
  }
  return { ok: true, id: row.id, createdAt: row.createdAt.toISOString() }
}

function followupMailAllowed(thread: LoadedThread): boolean {
  const { answer } = thread
  return limitFollowupMail(answer.questionId, answer.userId).allowed
}

/** The answerer ends the thread: closed, and the asker cannot reopen it. */
export async function endThread(thread: LoadedThread): Promise<void> {
  await prisma.replyThread.update({
    where: { answerId: thread.answerId },
    data: { closedAt: thread.closedAt ?? new Date(), endedBySender: true },
  })
}

// ---- The asker's side. Always scoped by the owning user. ----

/** A thread on an answer the user owns, or null (no thread, or not theirs). */
export async function ownedThread(userId: string, answerId: string) {
  return prisma.replyThread.findFirst({
    where: { answerId, answer: { userId } },
    select: {
      answerId: true,
      closedAt: true,
      endedBySender: true,
      mailTag: true,
      answer: {
        select: {
          keyEpoch: true,
          createdAt: true,
          question: { select: { text: true } },
        },
      },
    },
  })
}

/** What the answer page shows: allowed or not, state, and the ciphertexts when readable. */
export async function askerThreadView(
  user: { id: string; keyEpoch: number },
  answerId: string,
) {
  const owned = await prisma.answer.findFirst({
    where: { id: answerId, userId: user.id },
    select: {
      keyEpoch: true,
      thread: { select: { closedAt: true, endedBySender: true } },
    },
  })
  if (!owned) return null
  if (!owned.thread) {
    return {
      allowed: false,
      readable: false,
      closed: false,
      endedBySender: false,
      messages: [],
    }
  }
  const readable = owned.keyEpoch === user.keyEpoch
  const messages = readable
    ? await prisma.replyMessage.findMany({
        where: { answerId },
        orderBy: [...byTime],
        select: {
          id: true,
          fromAsker: true,
          createdAt: true,
          readAt: true,
          ciphertext: true,
        },
      })
    : []
  return {
    allowed: true,
    readable,
    closed: owned.thread.closedAt !== null,
    endedBySender: owned.thread.endedBySender,
    messages: messages.map((m) => ({
      id: m.id,
      fromAsker: m.fromAsker,
      createdAt: m.createdAt.toISOString(),
      readAt: m.readAt?.toISOString() ?? null,
      ciphertext: toB64(new Uint8Array(m.ciphertext)),
    })),
  }
}

export type ReplyResult =
  | { ok: true; id: string; createdAt: string; mailed: boolean }
  | { ok: false; status: 400 | 404 | 409 | 502; error: string }

/**
 * The asker's reply. The ciphertext is stored; when `mail` is present the text
 * is emailed to the address the browser read out of the opened answer, in the
 * same request, and the row is deleted again if the mail fails. The address
 * and the text are used for that one send and then dropped.
 */
export async function postReply(
  user: { id: string; keyEpoch: number; name: string; emailVerified: boolean },
  answerId: string,
  input: {
    ciphertext: Uint8Array
    mail: { to: string; text: string; mailKey: unknown } | null
    /** Checked just before an email goes out: the emailed-reply limits for this account and thread. */
    mailLimit: () => LimitResult
  },
): Promise<ReplyResult | { ok: false; status: 429; limit: LimitResult }> {
  // A reply speaks as the asker and can send mail: not before the address is confirmed.
  if (!user.emailVerified)
    return { ok: false, status: 409, error: "unverified" }
  const thread = await ownedThread(user.id, answerId)
  if (!thread) return { ok: false, status: 404, error: "not_found" }
  // Mail goes only to the address the answerer typed, as the tag proves.
  if (
    input.mail &&
    !mailTagMatches(thread.mailTag, input.mail.mailKey, input.mail.to)
  )
    return { ok: false, status: 400, error: "bad_request" }
  if (thread.answer.keyEpoch !== user.keyEpoch)
    return { ok: false, status: 409, error: "unreadable" }
  if (thread.closedAt) return { ok: false, status: 409, error: "closed" }
  if (input.mail) {
    const limit = input.mailLimit()
    if (!limit.allowed) return { ok: false, status: 429, limit }
  }
  const count = await prisma.replyMessage.count({ where: { answerId } })
  if (count >= CAPS.threadMessages)
    return { ok: false, status: 409, error: "thread_full" }

  const row = await createMessage({
    answerId,
    fromAsker: true,
    ciphertext: new Uint8Array(input.ciphertext),
  })
  if (input.mail) {
    try {
      await sendReplyEmail({
        to: input.mail.to,
        askerName: user.name,
        question: thread.answer.question.text.replace(/\*/g, ""),
        answerId,
        text: input.mail.text,
        reportUrl: replyReportUrl({
          to: getAbuseEmail(),
          siteUrl: getSiteUrl(),
          answerId,
        }),
      })
    } catch {
      // Dropped on purpose: the error could carry the address or the text.
      await prisma.replyMessage
        .delete({ where: { id: row.id } })
        .catch(() => {})
      return { ok: false, status: 502, error: "mail_failed" }
    }
  }
  return {
    ok: true,
    id: row.id,
    createdAt: row.createdAt.toISOString(),
    mailed: input.mail !== null,
  }
}

/** Marks the answerer's follow-ups as opened. Nothing about it is ever sent to the answerer. */
export async function markRepliesRead(userId: string, answerId: string) {
  await prisma.replyMessage.updateMany({
    where: {
      answerId,
      fromAsker: false,
      readAt: null,
      thread: { answer: { userId } },
    },
    data: { readAt: new Date() },
  })
}

/** Close, or reopen unless the answerer ended it. Returns false when the thread is not the user's. */
export async function setThreadClosed(
  userId: string,
  answerId: string,
  closed: boolean,
): Promise<"ok" | "not_found" | "ended"> {
  const thread = await ownedThread(userId, answerId)
  if (!thread) return "not_found"
  if (!closed && thread.endedBySender) return "ended"
  await prisma.replyThread.update({
    where: { answerId },
    data: { closedAt: closed ? (thread.closedAt ?? new Date()) : null },
  })
  return "ok"
}

/** Per answer: does it allow replies, and how many follow-ups has the asker not opened? */
export async function replySummaries(
  userId: string,
  answerIds: string[],
): Promise<Map<string, { allowed: boolean; unread: number }>> {
  const out = new Map<string, { allowed: boolean; unread: number }>()
  if (answerIds.length === 0) return out
  const [threads, unread] = await Promise.all([
    prisma.replyThread.findMany({
      where: { answerId: { in: answerIds }, answer: { userId } },
      select: { answerId: true },
    }),
    prisma.replyMessage.groupBy({
      by: ["answerId"],
      where: {
        answerId: { in: answerIds },
        fromAsker: false,
        readAt: null,
        thread: { answer: { userId } },
      },
      _count: { _all: true },
    }),
  ])
  const counts = new Map(unread.map((r) => [r.answerId, r._count._all]))
  for (const t of threads)
    out.set(t.answerId, { allowed: true, unread: counts.get(t.answerId) ?? 0 })
  return out
}

/** Unread follow-ups per question (readable answers only), for the dashboard list. */
export async function unreadRepliesByQuestion(
  userId: string,
  keyEpoch?: number,
): Promise<Map<string, number>> {
  const rows = await prisma.answer.findMany({
    where: {
      userId,
      ...(keyEpoch === undefined ? {} : { keyEpoch }),
      thread: {
        is: { messages: { some: { fromAsker: false, readAt: null } } },
      },
    },
    select: {
      questionId: true,
      thread: {
        select: {
          _count: {
            select: {
              messages: { where: { fromAsker: false, readAt: null } },
            },
          },
        },
      },
    },
  })
  const out = new Map<string, number>()
  for (const r of rows)
    out.set(
      r.questionId,
      (out.get(r.questionId) ?? 0) + (r.thread?._count.messages ?? 0),
    )
  return out
}
