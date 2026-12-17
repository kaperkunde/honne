"use client"

import { useCallback, useEffect, useState } from "react"

import { authClient } from "@/lib/client/auth-client"

import { KeyIcon } from "../icons"

type Row = {
  id: string
  name?: string | null
  createdAt?: string | Date | null
}

/** Passkeys sign you in. They do not unlock answers: the password does, once per device. */
export function Passkeys() {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const res = await authClient.passkey.listUserPasskeys().catch(() => null)
    setRows(res && !res.error ? ((res.data ?? []) as Row[]) : [])
  }, [])

  useEffect(() => {
    // Initial fetch after mount; the state it sets is the result of that fetch.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load()
  }, [load])

  async function add() {
    setBusy(true)
    setError(null)
    const res = await authClient.passkey
      .addPasskey({ name: `Passkey ${new Date().toISOString().slice(0, 10)}` })
      .catch(() => null)
    setBusy(false)
    if (!res || res.error) setError("The passkey was not added.")
    await load()
  }

  async function remove(id: string) {
    setBusy(true)
    await authClient.passkey.deletePasskey({ id }).catch(() => null)
    setBusy(false)
    await load()
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {rows === null ? (
        <p className="muted">Loading…</p>
      ) : rows.length === 0 ? (
        <p className="muted">No passkeys yet. A password always works.</p>
      ) : (
        <ul
          style={{
            listStyle: "none",
            margin: 0,
            padding: 0,
            display: "grid",
            gap: 8,
          }}
        >
          {rows.map((r) => (
            <li
              key={r.id}
              className="row"
              style={{ justifyContent: "space-between" }}
            >
              <span className="row" style={{ gap: 8 }}>
                <KeyIcon size={18} />
                {r.name || "Passkey"}
              </span>
              <button
                type="button"
                className="pill"
                disabled={busy}
                onClick={() => remove(r.id)}
                aria-label={`Remove ${r.name || "passkey"}`}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      {error ? (
        <div className="form-error" role="alert">
          {error}
        </div>
      ) : null}
      <div>
        <button
          className="btn btn-outline"
          type="button"
          onClick={add}
          disabled={busy}
        >
          <KeyIcon size={18} />
          Add a passkey
        </button>
      </div>
    </div>
  )
}
