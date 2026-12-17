import { toB64 } from "@/lib/crypto/encoding"
import { json } from "@/lib/http"
import { prisma } from "@/lib/prisma"
import { requireFullSession, sessionErrorResponse } from "@/lib/session"

export const dynamic = "force-dynamic"

/**
 * Everything the server holds for this account, answers still sealed. The
 * browser opens the answers and builds the one JSON file. A limited
 * (magic-link) session cannot export.
 */
export async function GET(request: Request) {
  try {
    const { user } = await requireFullSession(request.headers)
    const [account, questions, answers] = await Promise.all([
      prisma.user.findUnique({
        where: { id: user.id },
        select: {
          email: true,
          name: true,
          createdAt: true,
          notifyByEmail: true,
          keyEpoch: true,
        },
      }),
      prisma.question.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          slug: true,
          text: true,
          note: true,
          status: true,
          requireName: true,
          ogTone: true,
          imageMode: true,
          createdAt: true,
        },
      }),
      prisma.answer.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: "asc" },
      }),
    ])
    return json({
      account: account && {
        email: account.email,
        name: account.name,
        createdAt: account.createdAt.toISOString(),
        notifyByEmail: account.notifyByEmail,
        keyEpoch: account.keyEpoch,
      },
      questions: questions.map((q) => ({
        ...q,
        createdAt: q.createdAt.toISOString(),
      })),
      answers: answers.map((a) => ({
        id: a.id,
        questionId: a.questionId,
        keyEpoch: a.keyEpoch,
        createdAt: a.createdAt.toISOString(),
        readAt: a.readAt?.toISOString() ?? null,
        ciphertext: toB64(new Uint8Array(a.ciphertext)),
      })),
    })
  } catch (error) {
    return sessionErrorResponse(error)
  }
}
