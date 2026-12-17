"use client"

import Link from "next/link"
import { useState, type FormEvent } from "react"

import { useVault } from "@/lib/vault/use-vault"

import { InfoIcon, LockIcon } from "./icons"
import { Note } from "./note"

/**
 * "Unlock your questions": the password, once per device. The derived key
 * stays in this browser; the server only learns that the password is right
 * (to lift a magic-link session's limits).
 */
export function LockCard({
  onUnlocked,
  heading = "Unlock your questions",
}: {
  onUnlocked?: () => void
  heading?: string
}) {
  const vault = useVault()
  const [password, setPassword] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await vault.unlock(password)
      setPassword("")
      onUnlocked?.()
    } catch (err) {
      setError(
        err instanceof Error && err.name === "WrongPasswordError"
          ? "That password does not open your key. Check it and try again."
          : "Could not unlock. Check your connection and try again.",
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      className="card"
      onSubmit={submit}
      style={{
        marginTop: 16,
        display: "flex",
        flexDirection: "column",
        gap: 16,
        maxWidth: 560,
        marginInline: "auto",
      }}
    >
      <div className="row" style={{ gap: 12 }}>
        <LockIcon size={26} stroke="var(--primary)" />
        <h1 className="disp" style={{ fontSize: 24 }}>
          {heading}
        </h1>
      </div>
      <p className="muted">
        Your answers are locked with a key made from your password, so enter it
        once to read them on this device.
      </p>
      <div className="field">
        <label className="label" htmlFor="unlock-password">
          Password
        </label>
        <input
          id="unlock-password"
          className="input"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
        {error ? (
          <span className="field-error" role="alert">
            {error}
          </span>
        ) : null}
      </div>
      <button
        className="btn btn-primary btn-block"
        type="submit"
        disabled={busy || !password}
      >
        {busy ? "Unlocking…" : "Unlock"}
      </button>
      <Note tone="tint" icon={<InfoIcon size={20} />}>
        Forgot it? Every answer is also in your inbox. You can{" "}
        <Link href="/reset" className="link">
          reset your password
        </Link>
        , but old answers stay unreadable here.
      </Note>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 8,
          opacity: 0.6,
        }}
        aria-hidden="true"
      >
        {[90, 70, 80].map((w) => (
          <div
            key={w}
            style={{
              height: 14,
              borderRadius: 7,
              background: "var(--secondary)",
              width: `${w}%`,
            }}
          />
        ))}
      </div>
    </form>
  )
}
