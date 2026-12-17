"use client"

import { useState } from "react"

import { fromB64 } from "@/lib/crypto/encoding"
import { useVault } from "@/lib/vault/use-vault"

type Exported = {
  account: Record<string, unknown> | null
  questions: { id: string; [k: string]: unknown }[]
  answers: {
    id: string
    questionId: string
    keyEpoch: number
    createdAt: string
    readAt: string | null
    ciphertext: string
  }[]
}

/** Builds one JSON file in this browser: your account data plus every answer you can open. */
export function ExportData() {
  const vault = useVault()
  const [state, setState] = useState<"idle" | "working" | "error">("idle")

  async function run() {
    setState("working")
    try {
      const res = await fetch("/api/account/export", {
        credentials: "same-origin",
      })
      if (!res.ok) throw new Error("export")
      const data = (await res.json()) as Exported
      const answers = await Promise.all(
        data.answers.map(async (a) => {
          const base = {
            id: a.id,
            questionId: a.questionId,
            receivedAt: a.createdAt,
            readAt: a.readAt,
          }
          try {
            const p = await vault.openAnswer(
              fromB64(a.ciphertext),
              a.questionId,
            )
            return {
              ...base,
              readable: true,
              text: p.text,
              name: p.name ?? null,
              email: p.email ?? null,
            }
          } catch {
            return {
              ...base,
              readable: false,
              reason: "locked with an earlier key (before a password reset)",
            }
          }
        }),
      )
      const file = {
        exportedAt: new Date().toISOString(),
        account: data.account,
        questions: data.questions,
        answers,
      }
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(file, null, 2)], { type: "application/json" }),
      )
      const a = document.createElement("a")
      a.href = url
      a.download = "honne-export.json"
      document.body.append(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
      setState("idle")
    } catch {
      setState("error")
    }
  }

  return (
    <>
      <p className="muted">
        Download your account details, questions and answers as one JSON file.
        The answers are opened here, in your browser, so the file is the only
        readable copy Honne makes.
      </p>
      <div className="row" style={{ gap: 12 }}>
        <button
          type="button"
          className="btn btn-outline"
          onClick={run}
          disabled={state === "working" || vault.status !== "unlocked"}
        >
          {state === "working" ? "Preparing…" : "Export my data"}
        </button>
        {state === "error" ? (
          <span role="alert" className="field-error">
            Could not export. Try again.
          </span>
        ) : null}
      </div>
    </>
  )
}
