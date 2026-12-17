"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useState } from "react"

import { redeemMagicLink, tokenFromHash } from "@/lib/client/magic"

/**
 * Put on `/a/[answerId]`: if the URL has a `#t=` fragment, trade it for a
 * limited session, drop the fragment from the address bar and refresh.
 */
export function MagicRedeem() {
  const router = useRouter()
  const [state, setState] = useState<"idle" | "working" | "failed">("idle")

  useEffect(() => {
    const hash = window.location.hash
    if (!tokenFromHash(hash)) return
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setState("working")
    void redeemMagicLink(hash).then((result) => {
      history.replaceState(null, "", window.location.pathname)
      if (!result) return setState("failed")
      setState("idle")
      router.refresh()
    })
  }, [router])

  if (state === "failed") {
    return (
      <div className="form-error" role="alert">
        This link has expired or is not valid.{" "}
        <Link href="/sign-in">Sign in</Link> to read your answers.
      </div>
    )
  }
  return state === "working" ? (
    <p className="muted" role="status">
      Opening your answer…
    </p>
  ) : null
}
