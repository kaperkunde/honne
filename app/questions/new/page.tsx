import type { Metadata } from "next"

import { AppHeader } from "@/components/app-header"
import { QuestionEditor } from "@/components/editor/question-editor"
import { PageFrame } from "@/components/page-frame"
import { SiteFooter } from "@/components/site-footer"
import { UnlockGate } from "@/components/unlock-gate"
import { VerifyBanner } from "@/components/verify-banner"
import { pageSession } from "@/lib/session"
import { getSiteUrl } from "@/lib/site"

export const metadata: Metadata = { title: "New question" }
export const dynamic = "force-dynamic"

export default async function NewQuestionPage() {
  const { user, session } = await pageSession("/questions/new")
  return (
    <PageFrame>
      <AppHeader name={user.name} email={user.email} />
      {user.emailVerified ? null : <VerifyBanner email={user.email} />}
      <main>
        {session.limited ? (
          <UnlockGate heading="Unlock to ask a question" />
        ) : (
          <QuestionEditor
            question={null}
            host={new URL(getSiteUrl()).host}
            askerName={user.name.trim()}
          />
        )}
      </main>
      <SiteFooter />
    </PageFrame>
  )
}
