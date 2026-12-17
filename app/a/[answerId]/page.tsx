import type { Metadata } from "next"

import { AnswerView, SignedOutAnswer } from "@/components/answer/answer-view"
import { AppHeader } from "@/components/app-header"
import { Logo } from "@/components/logo"
import { MagicRedeem } from "@/components/magic-redeem"
import { PageFrame } from "@/components/page-frame"
import { SiteFooter } from "@/components/site-footer"
import { SignOutLink } from "@/components/sign-out"
import { getSession } from "@/lib/session"
import { getAbuseEmail, getSiteUrl } from "@/lib/site"

export const metadata: Metadata = {
  title: "Answer",
  robots: { index: false, follow: false },
}
export const dynamic = "force-dynamic"

export default async function AnswerPage({
  params,
}: {
  params: Promise<{ answerId: string }>
}) {
  const { answerId } = await params
  // No redirect without a session: a magic link's token is in the URL fragment,
  // which only the browser can read, so the page has to render first.
  const s = await getSession()
  return (
    <PageFrame narrow>
      <div style={{ maxWidth: 820, marginInline: "auto" }}>
        {s ? (
          <AppHeader name={s.user.name} email={s.user.email} />
        ) : (
          <header className="nav">
            <Logo />
          </header>
        )}
        <main>
          <MagicRedeem />
          {s ? (
            <AnswerView
              answerId={answerId}
              limited={s.session.limited}
              abuseEmail={getAbuseEmail()}
              siteUrl={getSiteUrl()}
            />
          ) : (
            <SignedOutAnswer answerId={answerId} />
          )}
        </main>
        <SiteFooter extra={s ? <SignOutLink /> : undefined} />
      </div>
    </PageFrame>
  )
}
