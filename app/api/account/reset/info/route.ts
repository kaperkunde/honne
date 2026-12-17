import { isSameOrigin } from "@kaperkunde/security"

import { badRequest, json, readJson, str } from "@/lib/http"
import { limitAccount, tooMany } from "@/lib/limits"
import { prisma } from "@/lib/prisma"

export const dynamic = "force-dynamic"

/**
 * POST { token } -> { userId, epoch }: what the reset page needs to wrap a new
 * key (the user id and the next epoch are bound into it). Holding the emailed
 * token already proves control of the mailbox.
 */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return json({ error: "forbidden" }, 403)
  const limited = limitAccount(request.headers)
  if (!limited.allowed) return tooMany(limited)
  const body = await readJson(request, 1024)
  const token = str(body?.token, 100)
  if (!token) return badRequest()
  const row = await prisma.verification.findFirst({
    where: { identifier: `reset-password:${token}` },
  })
  if (!row || row.expiresAt.getTime() < Date.now()) {
    return json({ error: "invalid_token" }, 400)
  }
  const user = await prisma.user.findUnique({
    where: { id: row.value },
    select: { keyEpoch: true },
  })
  if (!user) return json({ error: "invalid_token" }, 400)
  return json({ userId: row.value, epoch: user.keyEpoch + 1 })
}
