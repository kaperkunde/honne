"use client"

import { useEffect, useState } from "react"

import { Note } from "@/components/note"
import { POLICY } from "@/lib/policy-copy"

/** Email notifications on or off. Off means no inbox backup, and the warning says so. */
export function Notifications() {
  const [on, setOn] = useState<boolean | null>(null)
  const [warn, setWarn] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    fetch("/api/account/settings", { credentials: "same-origin" })
      .then((r) => r.json())
      .then((d: { notifyByEmail: boolean }) => live && setOn(d.notifyByEmail))
      .catch(() => live && setError("Could not load this setting."))
    return () => {
      live = false
    }
  }, [])

  async function set(value: boolean) {
    setBusy(true)
    setError(null)
    const res = await fetch("/api/account/settings", {
      method: "PATCH",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ notifyByEmail: value }),
    })
    setBusy(false)
    if (!res.ok) return setError("Could not save that. Try again.")
    setOn(value)
    setWarn(false)
  }

  return (
    <>
      <label className="row check">
        <input
          type="checkbox"
          checked={on === true}
          disabled={on === null || busy}
          onChange={(e) => (e.target.checked ? set(true) : setWarn(true))}
        />
        <span>
          <b>Email me when someone answers.</b> {POLICY.notifications.onNote}
        </span>
      </label>
      {warn ? (
        <Note tone="warn">
          <b>Turn off notifications?</b> {POLICY.notifications.offWarning}
          <div
            className="row"
            style={{ gap: 12, marginTop: 10, flexWrap: "wrap" }}
          >
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => set(false)}
              disabled={busy}
            >
              Turn off anyway
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => setWarn(false)}
            >
              Keep them on
            </button>
          </div>
        </Note>
      ) : null}
      {error ? (
        <div className="form-error" role="alert">
          {error}
        </div>
      ) : null}
    </>
  )
}
