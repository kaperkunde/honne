import "server-only"

import { toB64 } from "@/lib/crypto/encoding"
import { prisma } from "@/lib/prisma"
import { SLUG_RE } from "./slug"

export type PublicQuestion = {
  id: string
  slug: string
  text: string
  note: string | null
  /** "live" takes answers; "paused" covers paused links and unverified owners. */
  state: "live" | "paused"
  requireName: boolean
  askerName: string
  createdAt: Date
  imageVersion: number
  /** Current public key (base64url) and its epoch, for sealing in the browser. */
  publicKey: string
  epoch: number
  notify: boolean
}

/** What the public page and its key endpoint show. Never includes the asker's email. */
export async function getPublicQuestion(
  slug: string,
): Promise<PublicQuestion | null> {
  if (!SLUG_RE.test(slug)) return null
  const q = await prisma.question.findUnique({
    where: { slug },
    select: {
      id: true,
      slug: true,
      text: true,
      note: true,
      status: true,
      requireName: true,
      createdAt: true,
      imageVersion: true,
      user: {
        select: {
          name: true,
          emailVerified: true,
          keyEpoch: true,
          notifyByEmail: true,
          keys: { select: { epoch: true, publicKey: true } },
        },
      },
    },
  })
  if (!q) return null
  const key = q.user.keys.find((k) => k.epoch === q.user.keyEpoch)
  if (!key) return null
  return {
    id: q.id,
    slug: q.slug,
    text: q.text,
    note: q.note,
    state: q.status === "LIVE" && q.user.emailVerified ? "live" : "paused",
    requireName: q.requireName,
    askerName: q.user.name.trim(),
    createdAt: q.createdAt,
    imageVersion: q.imageVersion,
    publicKey: toB64(new Uint8Array(key.publicKey)),
    epoch: key.epoch,
    notify: q.user.notifyByEmail,
  }
}
