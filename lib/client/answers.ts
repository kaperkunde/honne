"use client"

import type { AnswerPayload } from "@/lib/crypto"
import { fromB64 } from "@/lib/crypto/encoding"

export type OpenedAnswer = {
  id: string
  createdAt: string
  readAt: string | null
  /** False when the answer could not be opened (damaged, or moved to another question). */
  ok: boolean
  text: string
  name?: string
  email?: string
  /** The thread key (base64url) when the answerer allowed replies. Opens only this answer's thread. */
  replyKey?: string
  /** From the server: does the answer have a thread, and how many follow-ups are unopened. */
  replies?: { allowed: boolean; unread: number }
}

export type AnswerRow = {
  id: string
  createdAt: string
  readAt: string | null
  ciphertext: string
  replies?: { allowed: boolean; unread: number }
}

/** Opens one row; a failure becomes an unreadable entry instead of throwing. */
export async function openRow(
  row: AnswerRow,
  questionId: string,
  openAnswer: (c: Uint8Array, q: string) => Promise<AnswerPayload>,
): Promise<OpenedAnswer> {
  try {
    const p = await openAnswer(fromB64(row.ciphertext), questionId)
    return {
      id: row.id,
      createdAt: row.createdAt,
      readAt: row.readAt,
      ok: true,
      text: p.text,
      name: p.name,
      email: p.email,
      replyKey: p.reply?.k,
      replies: row.replies,
    }
  } catch {
    return {
      id: row.id,
      createdAt: row.createdAt,
      readAt: row.readAt,
      ok: false,
      text: "",
      replies: row.replies,
    }
  }
}

export function initials(name?: string): string {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return "?"
  return (
    parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")
  ).toUpperCase()
}

export function snippet(text: string, max = 130): string {
  const flat = text.replace(/\s+/g, " ").trim()
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat
}
