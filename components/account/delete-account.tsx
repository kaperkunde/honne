"use client"

import { useRouter } from "next/navigation"
import { useState } from "react"

import { Note } from "@/components/note"
import { getVault } from "@/lib/vault/vault"

/** Deletes the account at once. Typing the word keeps a stray click from doing it. */
export function DeleteAccount() {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [word, setWord] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function run() {
    setBusy(true)
    setError(null)
    const res = await fetch("/api/account/delete", {
      method: "POST",
      credentials: "same-origin",
    })
    if (!res.ok) {
      setBusy(false)
      return setError("Could not delete the account. Try again.")
    }
    await getVault()
      .lock()
      .catch(() => null)
    router.push("/")
    router.refresh()
  }

  return (
    <>
      <p className="muted">
        Deletes your account, questions, images and answers right away. It
        cannot be undone, and Honne has no copy to give back.
      </p>
      {open ? (
        <Note tone="warn">
          <b>Delete everything?</b> Type <b>delete</b> to confirm.
          <div
            className="row"
            style={{ gap: 12, marginTop: 10, flexWrap: "wrap" }}
          >
            <input
              className="input"
              style={{ maxWidth: 200 }}
              aria-label="Type delete to confirm"
              value={word}
              onChange={(e) => setWord(e.target.value)}
            />
            <button
              type="button"
              className="btn btn-outline"
              style={{ color: "var(--destructive)" }}
              onClick={run}
              disabled={busy || word.trim().toLowerCase() !== "delete"}
            >
              {busy ? "Deleting…" : "Delete my account"}
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => setOpen(false)}
            >
              Cancel
            </button>
          </div>
        </Note>
      ) : (
        <div>
          <button
            type="button"
            className="btn btn-outline"
            style={{ color: "var(--destructive)" }}
            onClick={() => setOpen(true)}
          >
            Delete account
          </button>
        </div>
      )}
      {error ? (
        <div className="form-error" role="alert">
          {error}
        </div>
      ) : null}
    </>
  )
}
