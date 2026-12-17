"use client"

import { useRouter } from "next/navigation"

import { signOut } from "@/lib/client/flows"

/** Locks the vault, clears this device's key, ends the session. */
export function SignOutLink({ asButton = false }: { asButton?: boolean }) {
  const router = useRouter()
  async function go() {
    await signOut().catch(() => null)
    router.push("/")
    router.refresh()
  }
  return (
    <button
      type="button"
      className={asButton ? "btn btn-outline" : "theme-switch"}
      onClick={go}
    >
      Sign out
    </button>
  )
}
