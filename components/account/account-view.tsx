"use client"

import { useRouter } from "next/navigation"
import type { ReactNode } from "react"

import { LockCard } from "@/components/lock-card"
import { SignOutLink } from "@/components/sign-out"
import { useVault } from "@/lib/vault/use-vault"

import { DeleteAccount } from "./delete-account"
import { ExportData } from "./export-data"
import { Notifications } from "./notifications"
import { PasswordForm } from "./password-form"
import { Passkeys } from "./passkeys"
import { ProfileForm } from "./profile-form"
import { WordFilter } from "./word-filter"

function Section({
  id,
  title,
  children,
}: {
  id: string
  title: string
  children: ReactNode
}) {
  return (
    <section
      id={id}
      className="card"
      style={{ display: "flex", flexDirection: "column", gap: 14 }}
    >
      <h2 className="disp" style={{ fontSize: 22 }}>
        {title}
      </h2>
      {children}
    </section>
  )
}

export function AccountView({
  name,
  email,
  limited,
}: {
  name: string
  email: string
  limited: boolean
}) {
  const vault = useVault()
  const router = useRouter()

  // A magic-link session cannot change settings until the password lifts its limits.
  if (limited || (vault.ready && vault.status === "locked")) {
    return (
      <LockCard
        heading="Unlock to manage your account"
        onUnlocked={() => router.refresh()}
      />
    )
  }

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 20,
        marginTop: 8,
      }}
    >
      <h1 className="disp" style={{ fontSize: 32 }}>
        Account
      </h1>
      <p className="muted">Signed in as {email}.</p>

      <Section id="profile" title="Display name">
        <ProfileForm name={name} />
      </Section>
      <Section id="password" title="Password">
        <PasswordForm />
      </Section>
      <Section id="passkeys" title="Passkeys">
        <Passkeys />
      </Section>

      <Section id="notifications" title="Notifications">
        <Notifications />
      </Section>
      <Section id="word-filter" title="Word filter">
        <WordFilter />
      </Section>
      <Section id="export" title="Export my data">
        <ExportData />
      </Section>
      <Section id="delete" title="Delete account">
        <DeleteAccount />
      </Section>

      <div>
        <SignOutLink asButton />
      </div>
    </div>
  )
}
