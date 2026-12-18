import "server-only"

import { isUniqueViolation } from "@kaperkunde/next-kit/prisma"

import { prisma } from "@/lib/prisma"
import { unreadRepliesByQuestion } from "@/lib/replies/service"
import { newSlug } from "./slug"
import type { Tone } from "./validate"

export type QuestionSummary = {
  id: string
  slug: string
  text: string
  note: string | null
  status: "LIVE" | "PAUSED"
  requireName: boolean
  ogTone: Tone
  imageMode: "GENERATED" | "UPLOADED"
  imageVersion: number
  createdAt: string
  answers: number
  unread: number
  /** Follow-ups from answerers that the asker has not opened yet. */
  unreadReplies: number
  lastAnswerAt: string | null
}

/** The owner's questions with counts, newest first. */
export async function listQuestions(
  userId: string,
  /** The account's current key epoch: replies on older answers cannot be read, so they are not counted. */
  keyEpoch?: number,
): Promise<QuestionSummary[]> {
  const [questions, totals, unread, last, unreadReplies] = await Promise.all([
    prisma.question.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
    }),
    prisma.answer.groupBy({
      by: ["questionId"],
      where: { userId },
      _count: { _all: true },
    }),
    prisma.answer.groupBy({
      by: ["questionId"],
      where: { userId, readAt: null },
      _count: { _all: true },
    }),
    prisma.answer.groupBy({
      by: ["questionId"],
      where: { userId },
      _max: { createdAt: true },
    }),
    unreadRepliesByQuestion(userId, keyEpoch),
  ])
  const count = (rows: { questionId: string; _count: { _all: number } }[]) =>
    new Map(rows.map((r) => [r.questionId, r._count._all]))
  const t = count(totals)
  const u = count(unread)
  const l = new Map(last.map((r) => [r.questionId, r._max.createdAt]))
  const out = questions.map((q) => ({
    id: q.id,
    slug: q.slug,
    text: q.text,
    note: q.note,
    status: q.status,
    requireName: q.requireName,
    ogTone: q.ogTone as Tone,
    imageMode: q.imageMode,
    imageVersion: q.imageVersion,
    createdAt: q.createdAt.toISOString(),
    answers: t.get(q.id) ?? 0,
    unread: u.get(q.id) ?? 0,
    unreadReplies: unreadReplies.get(q.id) ?? 0,
    lastAnswerAt: l.get(q.id)?.toISOString() ?? null,
  }))
  return out
}

/** A question owned by this user, or null (never reveals that another user's exists). */
export function ownedQuestion(userId: string, id: string) {
  return prisma.question.findFirst({ where: { id, userId } })
}

/** Creates a question with a fresh slug, retrying on the (very unlikely) collision. */
export async function createQuestion(
  userId: string,
  data: {
    text: string
    note: string | null
    requireName: boolean
    ogTone: Tone
  },
) {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      return await prisma.question.create({
        data: { userId, slug: newSlug(), ...data },
      })
    } catch (error) {
      if (!isUniqueViolation(error)) throw error
    }
  }
  throw new Error("Could not make a unique link.")
}

/** A new slug: the old link stops working at once. */
export async function regenerateSlug(id: string) {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      return await prisma.question.update({
        where: { id },
        data: { slug: newSlug(), imageVersion: { increment: 1 } },
      })
    } catch (error) {
      if (!isUniqueViolation(error)) throw error
    }
  }
  throw new Error("Could not make a unique link.")
}
