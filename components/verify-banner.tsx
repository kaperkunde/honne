"use client"

import { useState } from "react"

import { authClient } from "@/lib/client/auth-client"

import { MailIcon } from "./icons"
import { Note } from "./note"

/** Shown until the email is confirmed: question links are not live before that. */
export function VerifyBanner({ email }: { email: string }) {
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">(
    "idle",
  )
  async function resend() {
    setState("sending")
    const res = await authClient
      .sendVerificationEmail({ email, callbackURL: "/dashboard" })
      .catch(() => null)
    setState(res && !res.error ? "sent" : "error")
  }
  return (
    <div className="banner">
      <Note tone="warn" icon={<MailIcon size={20} />}>
        <b>Confirm your email to put a question link live.</b>
        <br />
        We sent a link to {email}. Until you open it, nobody can answer your
        questions.{" "}
        {state === "sent" ? (
          <span role="status">Sent again. Check your inbox.</span>
        ) : (
          <button
            type="button"
            className="theme-switch"
            onClick={resend}
            disabled={state === "sending"}
          >
            {state === "sending" ? "Sending…" : "Send it again"}
          </button>
        )}
        {state === "error" ? (
          <span role="alert"> Could not send it. Try again in a minute.</span>
        ) : null}
      </Note>
    </div>
  )
}
