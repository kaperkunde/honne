import "server-only"

import { prisma } from "@/lib/prisma"
import { getSiteUrl } from "@/lib/site"
import {
  MAGIC_TTL_MS,
  hashMagicToken,
  magicUrl,
  newMagicToken,
} from "@/lib/magic-token"

/**
 * Makes a sign-in shortcut for one answer and returns the link to put in the
 * new-answer email: `https://…/a/<answerId>#t=<token>`. Only the SHA-256 of
 * the token is stored. The link carries no key material.
 */
export async function issueMagicLink(
  userId: string,
  answerId: string,
  now = new Date(),
): Promise<string> {
  const token = newMagicToken()
  const hash = hashMagicToken(token)!
  await prisma.magicLink.create({
    data: {
      tokenHash: new Uint8Array(hash),
      userId,
      answerId,
      expiresAt: new Date(now.getTime() + MAGIC_TTL_MS),
    },
  })
  return magicUrl(getSiteUrl(), answerId, token)
}
