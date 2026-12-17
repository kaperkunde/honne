"use client"

import { useEffect, useState } from "react"

import { fromB64, toB64 } from "@/lib/crypto/encoding"
import {
  decodeWords,
  encodeWords,
  MAX_WORDS,
  parseWords,
} from "@/lib/client/word-filter"
import { POLICY } from "@/lib/policy-copy"
import { useVault } from "@/lib/vault/use-vault"

/** The blur list, sealed to your own key before it is saved: the server cannot read the words. */
export function WordFilter() {
  const vault = useVault()
  const [text, setText] = useState("")
  const [state, setState] = useState<
    "loading" | "ready" | "saving" | "saved" | "error"
  >("loading")

  useEffect(() => {
    if (vault.status !== "unlocked") return
    let live = true
    void (async () => {
      try {
        const res = await fetch("/api/account/settings", {
          credentials: "same-origin",
        })
        const d = (await res.json()) as { wordFilter: string | null }
        const words = d.wordFilter
          ? decodeWords(await vault.open(fromB64(d.wordFilter)))
          : []
        if (live) {
          setText(words.join("\n"))
          setState("ready")
        }
      } catch {
        if (live) setState("error")
      }
    })()
    return () => {
      live = false
    }
  }, [vault])

  async function save() {
    setState("saving")
    try {
      const words = parseWords(text)
      const sealed = words.length
        ? toB64(await vault.sealToSelf(encodeWords(words)))
        : null
      const res = await fetch("/api/account/settings", {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ wordFilter: sealed }),
      })
      if (!res.ok) throw new Error("save")
      setText(words.join("\n"))
      setState("saved")
    } catch {
      setState("error")
    }
  }

  return (
    <>
      <p className="muted">{POLICY.wordFilter.explain}</p>
      <div className="field">
        <label className="label" htmlFor="words">
          Words to blur{" "}
          <span className="opt">(one per line, up to {MAX_WORDS})</span>
        </label>
        <textarea
          id="words"
          className="input textarea"
          style={{ minHeight: 100 }}
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            setState("ready")
          }}
          disabled={state === "loading"}
        />
      </div>
      <div className="row" style={{ gap: 12 }}>
        <button
          type="button"
          className="btn btn-primary"
          onClick={save}
          disabled={state === "loading" || state === "saving"}
        >
          {state === "saving" ? "Saving…" : "Save word list"}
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
    </>
  )
}
