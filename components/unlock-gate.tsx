"use client"

import { useRouter } from "next/navigation"

import { LockCard } from "@/components/lock-card"

/** For pages a magic-link (limited) session may not use: the password lifts the limit. */
export function UnlockGate({ heading }: { heading: string }) {
  const router = useRouter()
  return <LockCard heading={heading} onUnlocked={() => router.refresh()} />
}
