import { createMailer, type EmailTheme } from "@kaperkunde/mail"
import { OPERATOR } from "@kaperkunde/next-kit"

import { FEEDBACK_HELP } from "@/lib/feedback-help"
import { longStamp } from "@/lib/format"
import { POLICY } from "@/lib/policy-copy"
import { mailUnreachable, reportFailure } from "@/lib/problems/failures"
import { getAbuseEmail, getSiteUrl } from "@/lib/site"

/** Honne's mail theme: the light tokens, with `color-scheme: light dark`. */
export function honneEmailTheme(siteUrl: string): EmailTheme {
  return {
    name: "Honne",
    siteUrl,
    colors: {
      page: "#F7F4EE",
      card: "#FFFDF9",
      border: "#D9D1C3",
      heading: "#1D2130",
      text: "#1D2130",
      muted: "#5A5F70",
      primary: "#28496F",
      onPrimary: "#FFFFFF",
    },
    fonts: {
      body: "Figtree, system-ui, -apple-system, 'Segoe UI', sans-serif",
      heading: "'Zen Maru Gothic', Figtree, system-ui, sans-serif",
    },
    radius: 14,
    colorScheme: "light dark",
    footerLinks: [
      { label: "Privacy", url: `${siteUrl}/privacy` },
      { label: "Terms", url: `${siteUrl}/terms` },
    ],
    operator: {
      name: OPERATOR.name,
      url: OPERATOR.url,
      country: OPERATOR.country,
      kvk: OPERATOR.kvk,
    },
  }
}

const smtp = createMailer({
  prefix: "HONNE_SMTP",
  defaultFrom: "Honne <honne@kaperkun.de>",
  theme: () => honneEmailTheme(getSiteUrl()),
})

/** Every email goes out here, so this is where a mail server that is away shows. */
export const mailer: typeof smtp = {
  ...smtp,
  async send(message) {
    try {
      await smtp.send(message)
    } catch (error) {
      const code = mailUnreachable(error)
      if (code) void reportFailure("mail-unreachable", code)
      throw error
    }
  },
}

export async function sendVerificationEmail(to: string, url: string) {
  await mailer.send({
    to,
    subject: "Confirm your email for Honne",
    heading: "Confirm your email",
    paragraphs: [
      "Confirm this address and your question links can go live. Until then nobody can answer them.",
    ],
    cta: { text: "Confirm my email", url },
    footnote: "If you did not make a Honne account, you can ignore this email.",
    reason:
      "You're receiving this because this address was used to sign up for Honne.",
  })
}

export async function sendResetEmail(to: string, url: string) {
  await mailer.send({
    to,
    subject: "Reset your Honne password",
    heading: "Choose a new password",
    paragraphs: [
      "Someone asked to reset the password for this address. The link works for one hour.",
      [
        { strong: "Old answers cannot be read after a reset." },
        " Your answers are locked with a key made from your old password, which Honne never has. Each one is also in your inbox, where we emailed it. New answers will work normally.",
      ],
    ],
    cta: { text: "Choose a new password", url },
    footnote:
      "If you did not ask for this, you can ignore this email. Your password stays as it is.",
    reason:
      "You're receiving this because someone asked to reset the password for this address.",
  })
}

export type AnswerMail = { text: string; name?: string; email?: string }

/**
 * The new-answer notification. The answer goes in the mail package's quote
 * block, one string per line. Reply-To is the answerer's email when they gave
 * one (unverified, shown as typed).
 */
export async function sendAnswerEmail(input: {
  to: string
  question: string
  slug: string
  answerId: string
  receivedAt: Date
  magicUrl: string
  reportUrl: string
  mail: AnswerMail
}) {
  const { mail } = input
  const site = getSiteUrl()
  const title =
    input.question.length > 80
      ? `${input.question.slice(0, 79)}…`
      : input.question
  const answerLines = mail.text.trim().split(/\r?\n/)
  const anonymous = !mail.name && !mail.email
  await mailer.send({
    to: input.to,
    subject: `New answer: "${title}"`,
    ...(mail.email ? { replyTo: mail.email } : {}),
    heading: "Someone answered your question",
    paragraphs: [
      "Your question",
      [{ strong: input.question }],
      anonymous
        ? [{ strong: "Anonymous: " }, "no name or email given"]
        : [
            ...(mail.name ? [{ strong: "From: " }, `${mail.name}\n`] : []),
            ...(mail.email ? [{ strong: "Email: " }, `${mail.email}\n`] : []),
          ],
      [{ strong: "Received: " }, longStamp(input.receivedAt, true)],
      "Their answer",
    ],
    quote: answerLines,
    cta: { text: "Open this answer", url: input.magicUrl },
    secondaryLink: {
      text: `${FEEDBACK_HELP.prompt} ${FEEDBACK_HELP.linkText}`,
      url: `${site}${FEEDBACK_HELP.path}`,
    },
    footnote: `The button signs you in on this device, so you can read the answer in Honne. It is a shortcut, not a key: it cannot unlock your data. It works for 7 days. ${POLICY.abuseGuidance.email}`,
    links: [
      { label: "Report this answer", url: input.reportUrl },
      { label: "Manage notifications", url: `${site}/account#notifications` },
    ],
    reason:
      "You are getting this because someone answered a question you asked on Honne. This email holds the only readable copy of the answer; in Honne it stays encrypted, and we cannot read it.",
  })
}

const REPLY_FOOTNOTE =
  "To write back, open the private reply link you were given when you sent your answer. Honne does not have that link and cannot send it to you. Do not reply to this email: it will not reach them. If you lost the link, you can send a new answer through the question's page, if it is still open."

function shorten(question: string): string {
  return question.length > 80 ? `${question.slice(0, 79)}…` : question
}

/**
 * The asker's reply, emailed to an answerer who left an address and allowed
 * replies. The reply text is the only readable copy that leaves the browser.
 * No Reply-To (the asker's address is not disclosed), no button (the server
 * does not have the answerer's reply link and cannot make one).
 */
export async function sendReplyEmail(input: {
  to: string
  askerName: string
  question: string
  answerId: string
  text: string
  reportUrl: string
}) {
  const name = input.askerName.trim()
  await mailer.send({
    to: input.to,
    subject: `A reply to your answer: "${shorten(input.question)}"`,
    heading: name
      ? `${name} replied to your answer`
      : "The person you answered replied",
    paragraphs: ["The question", [{ strong: input.question }], "Their reply"],
    quote: input.text.trim().split(/\r?\n/),
    footnote: REPLY_FOOTNOTE,
    links: [{ label: "Report this reply", url: input.reportUrl }],
    reason: `You are getting this because this address was typed in with an answer to a question on Honne, with replies allowed. If that was not you, you can ignore this email or tell us at ${getAbuseEmail()}. This email is the readable copy of the reply; in Honne it stays encrypted, and we cannot read it.`,
  })
}

/**
 * The answerer's follow-up, emailed to the asker when notifications are on.
 * Like a new answer: the quote is the only readable copy, the button signs the
 * asker in for this answer. No Reply-To: the server does not know an address.
 */
export async function sendFollowupEmail(input: {
  to: string
  question: string
  slug: string
  answerId: string
  receivedAt: Date
  magicUrl: string
  reportUrl: string
  text: string
}) {
  const site = getSiteUrl()
  await mailer.send({
    to: input.to,
    subject: `New reply: "${shorten(input.question)}"`,
    heading: "Someone wrote back under an answer",
    paragraphs: [
      "Your question",
      [{ strong: input.question }],
      [{ strong: "Received: " }, longStamp(input.receivedAt, true)],
      "What they wrote",
    ],
    quote: input.text.trim().split(/\r?\n/),
    cta: { text: "Open this thread", url: input.magicUrl },
    footnote: `The button signs you in on this device, so you can read the thread in Honne. It is a shortcut, not a key: it cannot unlock your data. It works for 7 days. ${POLICY.abuseGuidance.email}`,
    links: [
      { label: "Report this reply", url: input.reportUrl },
      { label: "Manage notifications", url: `${site}/account#notifications` },
    ],
    reason:
      "You are getting this because someone wrote back under an answer to a question you asked on Honne. This email holds the only readable copy of the message; in Honne it stays encrypted, and we cannot read it.",
  })
}
