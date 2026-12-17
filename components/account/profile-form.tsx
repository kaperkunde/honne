"use client"

import { useRouter } from "next/navigation"
import { useState, type FormEvent } from "react"

import { authClient } from "@/lib/client/auth-client"

export function ProfileForm({ name: initial }: { name: string }) {
  const router = useRouter()
  const [name, setName] = useState(initial)
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">(
    "idle",
  )

  async function submit(e: FormEvent) {
    e.preventDefault()
    setState("saving")
    const res = await authClient
      .updateUser({ name: name.trim() })
      .catch(() => null)
    if (!res || res.error) return setState("error")
    setState("saved")
    router.refresh()
  }

  return (
    <form
      onSubmit={submit}
      style={{ display: "flex", flexDirection: "column", gap: 14 }}
    >
      <div className="field">
        <label className="label" htmlFor="display-name">
          Display name <span className="opt">(optional)</span>
        </label>
        <input
          id="display-name"
          className="input"
          maxLength={80}
          value={name}
          onChange={(e) => {
            setName(e.target.value)
            setState("idle")
          }}
        />
        <span className="hint">
          Public. Your question pages say &ldquo;{name.trim() || "Someone"}{" "}
          asks&rdquo;.
        </span>
      </div>
      <div className="row" style={{ gap: 12 }}>
        <button
          className="btn btn-primary"
          type="submit"
          disabled={state === "saving"}
        >
          {state === "saving" ? "Saving…" : "Save name"}
        </button>
        {state === "saved" ? (
          <span role="status" className="muted">
            Saved.
          </span>
        ) : null}
        {state === "error" ? (
          <span role="alert" className="field-error">
            Could not save. Try again.
          </span>
        ) : null}
      </div>
    </form>
  )
}
