import type { Metadata } from "next"

import { AuthShell } from "@/components/auth-shell"
import { ResetForm } from "@/components/auth-forms"

export const metadata: Metadata = {
  title: "Choose a new password",
  robots: { index: false },
}

export default async function ResetTokenPage({
  params,
}: {
  params: Promise<{ token: string }>
}) {
  const { token } = await params
  return (
    <AuthShell
      copy={{
        eyebrow: "Reset password",
        title: "Choose a new password.",
        text: "You can get back in. Your old answers cannot come with you, and we want you to know that before you continue.",
      }}
    >
      <ResetForm token={token} />
    </AuthShell>
  )
}
