import { utcStamp } from "@/lib/format"
import { POLICY } from "@/lib/policy-copy"

/** A mailto: URL; spaces are %20 (not +) so every mail app reads it the same. */
export function mailto(to: string, subject: string, body: string): string {
  return `mailto:${encodeURIComponent(to).replace("%40", "@")}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
}

export type AnswerReportInput = {
  to: string
  siteUrl: string
  answerId: string
  slug: string
  createdAt: Date
}

/** The editable body of an answer report. The reporter can change it before sending. */
export function answerReportBody(i: Omit<AnswerReportInput, "to">): string {
  const p = POLICY.answerReport
  return [
    p.intro,
    "",
    POLICY.abuseGuidance.reportLine,
    "",
    `${p.idLabel}: ${i.answerId}`,
    `${p.urlLabel}: ${i.siteUrl}/q/${i.slug}`,
    `${p.timeLabel}: ${utcStamp(i.createdAt)}`,
    "",
    p.outro,
    "",
  ].join("\n")
}

export function answerReportUrl(i: AnswerReportInput): string {
  return mailto(
    i.to,
    POLICY.answerReport.subject(i.answerId),
    answerReportBody(i),
  )
}

export type PageReportInput = {
  to: string
  siteUrl: string
  /** Absent on the landing page's "Report abuse": the page lines are left out. */
  page?: { slug: string; createdAt: Date }
}

export function pageReportBody(i: Omit<PageReportInput, "to">): string {
  const p = POLICY.pageReport
  const lines: string[] = []
  if (i.page) {
    lines.push(
      `${p.urlLabel}: ${i.siteUrl}/q/${i.page.slug}`,
      `${p.timeLabel}: ${utcStamp(i.page.createdAt)}`,
      "",
    )
  }
  lines.push(p.reason, "", p.name, p.email, p.confirm, "")
  return lines.join("\n")
}

export function pageReportUrl(i: PageReportInput): string {
  return mailto(i.to, POLICY.pageReport.subject, pageReportBody(i))
}
