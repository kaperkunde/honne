import { createMailer, type EmailTheme } from "@kaperkunde/mail"
import { OPERATOR } from "@kaperkunde/next-kit"

import { getSiteUrl } from "@/lib/site"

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

export const mailer = createMailer({
  prefix: "HONNE_SMTP",
  defaultFrom: "Honne <honne@kaperkun.de>",
  theme: () => honneEmailTheme(getSiteUrl()),
})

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
