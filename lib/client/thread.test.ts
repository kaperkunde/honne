import { beforeAll, describe, expect, it } from "vitest"

import {
  THREAD_DIR,
  deriveThread,
  loadSodium,
  newReplySecret,
  sealThreadMessage,
  toB64,
  type Sodium,
} from "@/lib/crypto"

import { openMessages } from "./thread"

let sodium: Sodium
beforeAll(async () => {
  sodium = await loadSodium()
})

describe("openMessages", () => {
  it("opens each message in the direction the server says, and marks the rest unreadable", () => {
    const { key } = deriveThread(sodium, newReplySecret(sodium))
    const other = deriveThread(sodium, newReplySecret(sodium)).key
    const wire = (fromAsker: boolean, text: string, k = key, dir?: number) => ({
      id: text,
      fromAsker,
      createdAt: "2026-12-18T10:00:00.000Z",
      ciphertext: toB64(
        sealThreadMessage(
          sodium,
          k,
          (dir ?? (fromAsker ? THREAD_DIR.asker : THREAD_DIR.answerer)) as 1,
          text,
        ),
      ),
    })
    const out = openMessages(sodium, key, [
      wire(true, "from the asker"),
      wire(false, "from the answerer"),
      // The server labels an answerer's message as the asker's: it must not open.
      { ...wire(false, "relabelled"), fromAsker: true },
      wire(true, "wrong key", other),
    ])
    expect(out.map((m) => m.text)).toEqual([
      "from the asker",
      "from the answerer",
      null,
      null,
    ])
  })
})
