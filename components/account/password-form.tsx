"use client"

import { useState, type FormEvent } from "react"

import { FlowError, changePassword, passwordProblem } from "@/lib/client/flows"

import { Note } from "../note"

/** Needs the old password: the same secret key is re-wrapped, so old answers stay readable. */
export function PasswordForm() {
  const [current, setCurrent] = useState("")
  const [next, setNext] = useState("")
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle")
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    const problem = passwordProblem(next)
    if (problem) return setError(problem)
    setState("saving")
    try {
      await changePassword({ currentPassword: current, newPassword: next })
      setCurrent("")
      setNext("")
      setState("saved")
    } catch (err) {
      setState("idle")
      setError(
        err instanceof FlowError && err.code === "wrong_password"
          ? "Your current password is not right."
          : err instanceof FlowError && err.code === "weak_password"
            ? err.message
            : "Could not change it. Try again.",
      )
    }
  }

  return (
    <form
      onSubmit={submit}
      style={{ display: "flex", flexDirection: "column", gap: 14 }}
    >
      <div className="field">
        <label className="label" htmlFor="current-password">
          Current password
        </label>
        <input
          id="current-password"
          className="input"
          type="password"
          autoComplete="current-password"
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
          required
        />
      </div>
      <div className="field">
        <label className="label" htmlFor="new-password">
          New password
        </label>
        <input
          id="new-password"
          className="input"
          type="password"
          autoComplete="new-password"
          value={next}
          onChange={(e) => setNext(e.target.value)}
          required
        />
        <span className="hint">At least 12 characters.</span>
      </div>
      <Note tone="tint">
        Changing your password keeps your old answers readable. Other devices
        are signed out.
      </Note>
      {error ? (
        <div className="form-error" role="alert">
          {error}
        </div>
      ) : null}
      {state === "saved" ? (
        <div className="note note-tint" role="status">
          Password changed.
        </div>
      ) : null}
      <div>
        <button
          className="btn btn-primary"
          type="submit"
          disabled={state === "saving"}
        >
          {state === "saving" ? "Changing…" : "Change password"}
        </button>
      </div>
    </form>
  )
}
