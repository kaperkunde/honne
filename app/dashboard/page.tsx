import type { Metadata } from "next"

import { AppHeader } from "@/components/app-header"
import { DashboardClient } from "@/components/dashboard/dashboard-client"
import { PageFrame } from "@/components/page-frame"
import { SiteFooter } from "@/components/site-footer"
import { SignOutLink } from "@/components/sign-out"
import { VerifyBanner } from "@/components/verify-banner"
import { listQuestions } from "@/lib/questions/service"
import { pageSession } from "@/lib/session"
import { getSiteUrl } from "@/lib/site"

export const metadata: Metadata = { title: "Your questions" }
export const dynamic = "force-dynamic"

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>
}) {
  const { user, session } = await pageSession("/dashboard")
  const { q } = await searchParams
  const questions = await listQuestions(user.id, user.keyEpoch)
  return (
    <PageFrame>
      <AppHeader name={user.name} email={user.email} />
      {user.emailVerified ? null : <VerifyBanner email={user.email} />}
      <main>
        <DashboardClient
          questions={questions}
          selectedId={q ?? null}
          host={new URL(getSiteUrl()).host}
          limited={session.limited}
        />
      </main>
      <SiteFooter extra={<SignOutLink />} />
    </PageFrame>
  )
}
