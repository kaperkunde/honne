import type { Metadata } from "next"

import { AppHeader } from "@/components/app-header"
import { DashboardClient } from "@/components/dashboard/dashboard-client"
import { PageFrame } from "@/components/page-frame"
import { SiteFooter } from "@/components/site-footer"
import { SignOutLink } from "@/components/sign-out"
import { VerifyBanner } from "@/components/verify-banner"
import { pageSession } from "@/lib/session"

export const metadata: Metadata = { title: "Your questions" }
export const dynamic = "force-dynamic"

export default async function DashboardPage() {
  const { user } = await pageSession("/dashboard")
  return (
    <PageFrame>
      <AppHeader name={user.name} email={user.email} />
      {user.emailVerified ? null : <VerifyBanner email={user.email} />}
      <main>
        <DashboardClient />
      </main>
      <SiteFooter extra={<SignOutLink />} />
    </PageFrame>
  )
}
