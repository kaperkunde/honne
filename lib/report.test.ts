import { describe, expect, it } from "vitest"

import { POLICY } from "./policy-copy"
import {
  answerReportBody,
  answerReportUrl,
  mailto,
  pageReportBody,
  pageReportUrl,
  replyReportBody,
  replyReportUrl,
} from "./report"

const created = new Date("2026-12-17T14:32:07.456Z")
const site = "https://honne.kaperkun.de"

describe("reports (plan section 9)", () => {
  it("builds the answer report body exactly", () => {
    expect(
      answerReportBody({
        siteUrl: site,
        answerId: "ckx123",
        slug: "Tk3x9_aQ2m",
        createdAt: created,
      }),
    ).toBe(
      [
        "I want to report an answer I received on Honne.",
        "",
        POLICY.abuseGuidance.reportLine,
        "",
        "Answer ID: ckx123",
        "Question URL: https://honne.kaperkun.de/q/Tk3x9_aQ2m",
        "Submitted (UTC): 2026-12-17 14:32:07",
        "",
        "Honne cannot read answers. If you want us to see it, paste it below.",
        "",
      ].join("\n"),
    )
  })

  it("tells the asker that deleting the question is the most effective step", () => {
    const body = answerReportBody({
      siteUrl: site,
      answerId: "a",
      slug: "Tk3x9_aQ2m",
      createdAt: created,
    })
    expect(body).toContain(
      "the most effective way to stop abuse is to delete the question",
    )
    expect(body).toContain("nobody can send anything further through that link")
    expect(body).toContain(
      "Pausing the link or making a new one are softer options",
    )
    const url = answerReportUrl({
      to: "abuse@kaperkun.de",
      siteUrl: site,
      answerId: "a",
      slug: "Tk3x9_aQ2m",
      createdAt: created,
    })
    expect(decodeURIComponent(url)).toContain("delete the question")
  })

  it("puts the subject and the body in the mailto link, editable by the reporter", () => {
    const url = answerReportUrl({
      to: "abuse@kaperkun.de",
      siteUrl: site,
      answerId: "ckx123",
      slug: "Tk3x9_aQ2m",
      createdAt: created,
    })
    expect(url.startsWith("mailto:abuse@kaperkun.de?subject=")).toBe(true)
    const q = new URLSearchParams(url.split("?")[1].replaceAll("+", "%2B"))
    expect(q.get("subject")).toBe("Honne report: answer ckx123")
    expect(q.get("body")).toContain("Submitted (UTC): 2026-12-17 14:32:07")
    expect(url).not.toContain("+")
  })

  it("builds the page report body with the Art. 16 prompts", () => {
    expect(
      pageReportBody({
        siteUrl: site,
        page: {
          slug: "Tk3x9_aQ2m",
          createdAt: new Date("2026-12-01T09:15:22Z"),
        },
      }),
    ).toBe(
      [
        "Page URL: https://honne.kaperkun.de/q/Tk3x9_aQ2m",
        "Question created (UTC): 2026-12-01 09:15:22",
        "",
        "Reason for the report:",
        "",
        "Your name:",
        "Your email:",
        "I believe in good faith that this report is accurate and complete: (yes/no)",
        "",
      ].join("\n"),
    )
  })

  it("leaves the page lines out for the landing page", () => {
    const body = pageReportBody({ siteUrl: site })
    expect(body).not.toContain("Page URL")
    expect(body).toContain("Reason for the report:")
    expect(pageReportUrl({ to: "abuse@kaperkun.de", siteUrl: site })).toContain(
      "subject=Honne%20report%3A%20question%20page",
    )
  })
})

describe("reply report", () => {
  it("names the answer and the question, and says Honne cannot read replies", () => {
    expect(
      replyReportBody({
        siteUrl: site,
        answerId: "ckx123",
      }),
    ).toBe(
      [
        "Answer ID: ckx123",
        "",
        "Honne cannot read replies. If you want us to see it, paste it below.",
        "",
        "Reason for the report:",
        "",
        "Your name:",
        "Your email:",
        "I believe in good faith that this report is accurate and complete: (yes/no)",
        "",
      ].join("\n"),
    )
  })

  it("is a mailto link with its own subject", () => {
    const url = replyReportUrl({
      to: "abuse@kaperkun.de",
      siteUrl: site,
      answerId: "ckx123",
    })
    expect(url.startsWith("mailto:abuse@kaperkun.de?subject=")).toBe(true)
    expect(decodeURIComponent(url)).toContain(
      "Honne report: reply on answer ckx123",
    )
    // No question link: a thread must not hand out the current one.
    expect(decodeURIComponent(url)).not.toContain("/q/")
  })
})

describe("mailto injection", () => {
  it("encodes the recipient so it cannot add parameters", () => {
    const url = mailto("a@b.co?bcc=x@evil.test", "s", "b")
    expect(url.startsWith("mailto:a@b.co%3Fbcc%3Dx%40evil.test?subject=")).toBe(
      true,
    )
    expect(url.split("?")).toHaveLength(2)
  })
})
