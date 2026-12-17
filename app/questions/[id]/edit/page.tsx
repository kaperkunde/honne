import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { AppHeader } from "@/components/app-header"
import { QuestionEditor } from "@/components/editor/question-editor"
import { PageFrame } from "@/components/page-frame"
import { SiteFooter } from "@/components/site-footer"
import { UnlockGate } from "@/components/unlock-gate"
import { VerifyBanner } from "@/components/verify-banner"
import { ownedQuestion } from "@/lib/questions/service"
import { pageSession } from "@/lib/session"
import { getSiteUrl } from "@/lib/site"

export const metadata: Metadata = { title: "Edit question" }
export const dynamic = "force-dynamic"

export default async function EditQuestionPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const { user, session } = await pageSession(`/questions/${id}/edit`)
  const q = session.limited ? null : await ownedQuestion(user.id, id)
  if (!session.limited && !q) notFound()
  return (
    <PageFrame>
      <AppHeader name={user.name} email={user.email} />
      {user.emailVerified ? null : <VerifyBanner email={user.email} />}
      <main>
        {q ? (
          <QuestionEditor
            question={{
              id: q.id,
              slug: q.slug,
              text: q.text,
              note: q.note,
              status: q.status,
              requireName: q.requireName,
              ogTone: q.ogTone,
              imageMode: q.imageMode,
              imageVersion: q.imageVersion,
            }}
            host={new URL(getSiteUrl()).host}
            askerName={user.name.trim()}
          />
        ) : (
          <UnlockGate heading="Unlock to edit your question" />
        )}
      </main>
      <SiteFooter />
    </PageFrame>
  )
}
