import type { Metadata } from "next"
import { redirect } from "next/navigation"

import { AuthShell } from "@/components/auth-shell"
import { SignUpForm } from "@/components/auth-forms"
import { getSession } from "@/lib/session"

export const metadata: Metadata = { title: "Create your account" }
export const dynamic = "force-dynamic"

export default async function SignUpPage() {
  if (await getSession().catch(() => null)) redirect("/dashboard")
  return (
    <AuthShell
      tabs="sign-up"
      copy={{
        eyebrow: "Create your account",
        title: "Start asking. It takes a minute.",
        text: "Just your email and a password. You stay signed in on this device, so you will rarely type it again.",
      }}
    >
      <SignUpForm />
    </AuthShell>
  )
}
