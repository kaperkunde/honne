import type { Metadata } from "next"

import { AccountView } from "@/components/account/account-view"
import { AppHeader } from "@/components/app-header"
import { PageFrame } from "@/components/page-frame"
import { SiteFooter } from "@/components/site-footer"
import { pageSession } from "@/lib/session"

export const metadata: Metadata = { title: "Account" }
export const dynamic = "force-dynamic"

export default async function AccountPage() {
  const { user, session } = await pageSession("/account")
  return (
    <PageFrame narrow>
      <AppHeader name={user.name} email={user.email} />
      <main>
        <AccountView
          name={user.name}
          email={user.email}
          limited={session.limited}
        />
      </main>
      <SiteFooter />
    </PageFrame>
  )
}
