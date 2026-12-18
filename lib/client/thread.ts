import {
  THREAD_DIR,
  fromB64,
  openThreadMessage,
  type Sodium,
} from "@/lib/crypto"

/** One thread message as the server sends it (ciphertext base64url). */
export type WireMessage = {
  id: string
  fromAsker: boolean
  createdAt: string
  readAt?: string | null
  ciphertext: string
}

/** A message opened in this browser. `text` is null when it could not be opened. */
export type OpenedMessage = {
  id: string
  fromAsker: boolean
  createdAt: string
  readAt: string | null
  text: string | null
}

/**
 * Opens every message with the thread key. The direction comes from the
 * server's `fromAsker`, and is part of what the cipher authenticates: a
 * message the server relabelled, altered or made up shows as unreadable.
 */
export function openMessages(
  sodium: Sodium,
  key: Uint8Array,
  messages: readonly WireMessage[],
): OpenedMessage[] {
  return messages.map((m) => {
    let text: string | null = null
    try {
      text = openThreadMessage(
        sodium,
        key,
        m.fromAsker ? THREAD_DIR.asker : THREAD_DIR.answerer,
        fromB64(m.ciphertext),
      )
    } catch {
      text = null
    }
    return {
      id: m.id,
      fromAsker: m.fromAsker,
      createdAt: m.createdAt,
      readAt: m.readAt ?? null,
      text,
    }
  })
}

/** POSTs a JSON body to a thread route and reads the answer. Never logs the body. */
export async function postJson(
  url: string,
  body: unknown,
): Promise<{ status: number; data: Record<string, unknown> }> {
  const res = await fetch(url, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
  return {
    status: res.status,
    data: (await res.json().catch(() => ({}))) as Record<string, unknown>,
  }
}
