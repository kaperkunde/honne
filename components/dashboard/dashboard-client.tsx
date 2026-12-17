"use client"

import { useRouter } from "next/navigation"

import { LockCard } from "@/components/lock-card"
import { MailIcon } from "@/components/icons"
import { Note } from "@/components/note"
import { useVault } from "@/lib/vault/use-vault"

/**
 * The dashboard body. Locked (new device, passkey sign-in, magic link): the
 * lock card. Unlocked: the questions list, which app-product fills in.
 */
export function DashboardClient() {
  const vault = useVault()
  const router = useRouter()

  if (!vault.ready) {
    return (
      <p className="muted" role="status" style={{ marginTop: 24 }}>
        Checking this device…
      </p>
    )
  }
  if (vault.status === "locked") {
    return <LockCard onUnlocked={() => router.refresh()} />
  }
  return (
    <div
      className="cols"
      style={{ gap: 28, alignItems: "flex-start", paddingTop: 8 }}
    >
      {/* SLOT (app-product): questions list, left column. */}
      <section
        style={{ flex: "1 1 340px", maxWidth: 420 }}
        aria-label="Your questions"
      >
        <div
          className="row"
          style={{ justifyContent: "space-between", marginBottom: 10 }}
        >
          <h1 className="disp" style={{ fontSize: 26 }}>
            Your questions
          </h1>
        </div>
        <p className="muted">You have not asked anything yet.</p>
      </section>
      {/* SLOT (app-product): answers of the selected question, right column. */}
      <section style={{ flex: "2 1 460px", minWidth: 0 }} aria-label="Answers">
        <div
          className="card"
          style={{ display: "flex", flexDirection: "column", gap: 16 }}
        >
          <p className="muted">Pick a question to read its answers here.</p>
          <Note icon={<MailIcon size={20} />}>
            Every answer is also in your inbox. That is your backup if you ever
            lose your password.
          </Note>
        </div>
      </section>
    </div>
  )
}
