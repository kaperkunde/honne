import type { Metadata } from "next"

import { AuthShell } from "@/components/auth-shell"
import { ResetRequestForm } from "@/components/auth-forms"

export const metadata: Metadata = { title: "Reset your password" }

export default function ResetPage() {
  return (
    <AuthShell
      copy={{
        eyebrow: "Reset password",
        title: "Forgot your password?",
        text: "We will email you a link. Old answers cannot come with you, and we tell you that again before you continue.",
      }}
    >
      <ResetRequestForm />
    </AuthShell>
  )
}
