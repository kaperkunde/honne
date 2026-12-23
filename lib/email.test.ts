import type { EmailContent } from "@kaperkunde/mail"
import { firstLink } from "@kaperkunde/mail/testing"
import { beforeEach, describe, expect, it, vi } from "vitest"

const sent = vi.hoisted(() => ({ send: vi.fn() }))
vi.mock("@kaperkunde/mail", async (original) => ({
  ...(await original<typeof import("@kaperkunde/mail")>()),
  createMailer: () => ({ send: sent.send }),
}))

import { renderEmail } from "@kaperkunde/mail"

import { honneEmailTheme, sendAnswerEmail } from "./email"

describe("the answer email", () => {
  beforeEach(() => {
    sent.send.mockReset()
    vi.stubEnv("HONNE_SITE_URL", "https://honne.example")
  })

  it("points to the page on taking feedback, after the link to the answer", async () => {
    const magicUrl = "https://honne.example/a/a1#t=token"
    await sendAnswerEmail({
      to: "asker@example.com",
      question: "What could I do better?",
      slug: "abcdefghij",
      answerId: "a1",
      receivedAt: new Date("2026-01-01T12:00:00Z"),
      magicUrl,
      reportUrl: "mailto:abuse@example.com",
      mail: { text: "Listen more." },
    })
    const content = sent.send.mock.calls[0][0] as EmailContent
    const { text, html } = renderEmail(
      content,
      honneEmailTheme("https://honne.example"),
    )
    expect(text).toContain("Hard feedback? Feeling reactive?")
    expect(text).toContain("https://honne.example/taking-feedback")
    expect(html).toContain('href="https://honne.example/taking-feedback"')
    expect(firstLink(text)).toBe(magicUrl)
  })
})
