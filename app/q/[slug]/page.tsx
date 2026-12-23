import type { Metadata } from "next"
import { headers } from "next/headers"
import { notFound } from "next/navigation"
import Link from "next/link"

import { ReportLink } from "@/components/report-link"
import { ReportProblem } from "@/components/report-problem"
import { AnswerForm } from "@/components/answer/answer-form"
import { Logo } from "@/components/logo"
import { PageFrame } from "@/components/page-frame"
import { ThemeSwitch } from "@/components/theme-switch"
import { limitUnknownSlug } from "@/lib/limits"
import { POLICY } from "@/lib/policy-copy"
import { recordQuestionPageView } from "@/lib/stats"
import { getPublicQuestion } from "@/lib/questions/public"
import { stripStars } from "@/lib/questions/og-text"
import { pageReportUrl } from "@/lib/report"
import { getAbuseEmail, getSiteUrl } from "@/lib/site"

export const dynamic = "force-dynamic"
type Props = { params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params
  const q = await getPublicQuestion(slug)
  if (!q) return { title: "Not found", robots: { index: false } }
  const site = getSiteUrl()
  const title = stripStars(q.text)
  const description = `${q.askerName || "Someone"} would like your honest answer. Anonymous is welcome.`
  const image = `${site}/og/${q.slug}/${q.imageVersion}`
  return {
    title,
    description,
    robots: { index: false, follow: false },
    openGraph: {
      title,
      description,
      type: "website",
      url: `${site}/q/${q.slug}`,
      siteName: "Honne",
      images: [{ url: image, width: 1200, height: 630 }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [image],
    },
  }
}

export default async function QuestionPage({ params }: Props) {
  const { slug } = await params
  const q = await getPublicQuestion(slug)
  if (!q) {
    // Probing for links costs the prober: unknown slugs are rate limited.
    const miss = limitUnknownSlug(await headers())
    if (!miss.allowed) {
      return (
        <PageFrame narrow>
          <main>
            <p className="muted" style={{ marginTop: 40 }}>
              Too many tries. Please wait a minute.
            </p>
          </main>
        </PageFrame>
      )
    }
    notFound()
  }
  // Counted as the template "/q/[slug]", with no visitor number (lib/stats).
  await recordQuestionPageView(await headers())
  const asker = q.askerName
  const report = pageReportUrl({
    to: getAbuseEmail(),
    siteUrl: getSiteUrl(),
    page: { slug: q.slug, createdAt: q.createdAt },
  })
  return (
    <PageFrame narrow>
      <div style={{ maxWidth: 760, marginInline: "auto" }}>
        <header className="nav">
          <Logo label="About Honne" />
          <span className="hint">Private feedback link</span>
        </header>
        <main
          style={{
            paddingTop: 20,
            display: "flex",
            flexDirection: "column",
            gap: 22,
          }}
        >
          <div>
            <div className="eyebrow">
              {asker ? `${asker} asks` : "Someone asks"}
            </div>
            <h1
              className="disp"
              style={{ fontSize: "clamp(30px,5.5cqw,42px)", marginTop: 10 }}
            >
              {stripStars(q.text)}
            </h1>
          </div>
          {q.note ? (
            <div
              className="card"
              style={{
                background: "var(--tint)",
                borderColor: "transparent",
                boxShadow: "none",
                fontSize: 17,
                lineHeight: 1.65,
              }}
            >
              <p style={{ whiteSpace: "pre-line" }}>{q.note}</p>
              {asker ? (
                <p className="muted" style={{ marginTop: 8, fontSize: 14 }}>
                  {asker}
                </p>
              ) : null}
            </div>
          ) : null}
          {q.state === "live" ? (
            <AnswerForm
              target={{
                slug: q.slug,
                questionId: q.id,
                askerName: asker,
                requireName: q.requireName,
                publicKey: q.publicKey,
                epoch: q.epoch,
                notify: q.notify,
              }}
            />
          ) : (
            <div className="card" role="status">
              <h2 className="disp" style={{ fontSize: 24 }}>
                This question is paused
              </h2>
              <p className="muted" style={{ marginTop: 8 }}>
                It is not taking answers right now. If you were sent this link,
                ask {asker || "the person who sent it"} to turn it back on.
              </p>
            </div>
          )}
        </main>
        <footer className="foot" style={{ marginTop: 48 }}>
          <div className="foot-links">
            <Link href="/privacy">Privacy</Link>
            <Link href="/terms">Terms</Link>
            <ReportLink href={report}>
              {POLICY.answerPage.reportLink}
            </ReportLink>
            <ReportProblem />
            <ThemeSwitch />
          </div>
          <div>Run by Kaperkunde. Open source.</div>
        </footer>
      </div>
    </PageFrame>
  )
}
