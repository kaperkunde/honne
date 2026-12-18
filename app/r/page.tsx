import type { Metadata } from "next"
import { headers } from "next/headers"

import { Logo } from "@/components/logo"
import { PageFrame } from "@/components/page-frame"
import { ThreadView } from "@/components/reply/thread-view"
import { getAbuseEmail, getSiteUrl } from "@/lib/site"
import { recordAnswererPageView } from "@/lib/stats"

export const metadata: Metadata = {
  title: "Your thread",
  // The page works only with the secret in the link; it should never be indexed.
  robots: { index: false, follow: false },
}
export const dynamic = "force-dynamic"

/**
 * The page a private reply link opens. The secret is in the fragment, so the
 * server never sees it and renders the same page for everybody; the browser
 * does the rest. Counted as the template "/r" with no visitor number.
 */
export default async function ReplyPage() {
  await recordAnswererPageView(await headers(), "/r")
  return (
    <PageFrame narrow>
      <div style={{ maxWidth: 760, marginInline: "auto" }}>
        <header className="nav">
          <Logo label="About Honne" />
          <span className="hint">Private reply link</span>
        </header>
        <ThreadView abuseEmail={getAbuseEmail()} siteUrl={getSiteUrl()} />
      </div>
    </PageFrame>
  )
}
