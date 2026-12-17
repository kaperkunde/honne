import type { Metadata } from "next"
import { redirect } from "next/navigation"

import { AuthShell } from "@/components/auth-shell"
import { SignInForm } from "@/components/auth-forms"
import { Note } from "@/components/note"
import { getSession } from "@/lib/session"

export const metadata: Metadata = { title: "Sign in" }
export const dynamic = "force-dynamic"

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; reset?: string }>
}) {
  const { next, reset } = await searchParams
  if (await getSession().catch(() => null)) redirect("/dashboard")
  return (
    <AuthShell
      tabs="sign-in"
      copy={{
        eyebrow: "Welcome back",
        title: "Sign in to your questions.",
        text: "New device? You will need to sign in once, then you stay signed in.",
      }}
    >
      {reset ? (
        <Note tone="tint">
          <b>Your password is changed.</b> Sign in with the new one.
        </Note>
      ) : null}
      <SignInForm next={next ?? null} />
    </AuthShell>
  )
}
