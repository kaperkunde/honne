"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useCallback, useEffect, useRef, useState } from "react"

import { MailIcon } from "@/components/icons"
import { Note } from "@/components/note"
import { stripStars } from "@/lib/questions/og-text"
import type { QuestionSummary } from "@/lib/questions/service"
import {
  initials,
  openRow,
  snippet,
  type AnswerRow,
  type OpenedAnswer,
} from "@/lib/client/answers"
import { matchesFilter, useWordFilter } from "@/lib/client/word-filter"
import { POLICY } from "@/lib/policy-copy"
import { shortStamp } from "@/lib/format"
import { useVault } from "@/lib/vault/use-vault"

type Page = {
  answers: AnswerRow[]
  next: string | null
  total: number
  legacy: number
}

/** The right column: one question, its link, and its answers opened in this browser. */
export function AnswersPanel({
  question,
  host,
  limited,
}: {
  question: QuestionSummary
  host: string
  limited: boolean
}) {
  const router = useRouter()
  const vault = useVault()
  const filter = useWordFilter()
  const [items, setItems] = useState<OpenedAnswer[]>([])
  const [next, setNext] = useState<string | null>(null)
  const [legacy, setLegacy] = useState(0)
  const [state, setState] = useState<"loading" | "ready" | "error">("loading")
  const [more, setMore] = useState(false)
  const [revealed, setRevealed] = useState<Set<string>>(new Set())
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [confirmLegacy, setConfirmLegacy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const loaded = useRef(false)

  const load = useCallback(
    async (cursor: string | null) => {
      const url = `/api/questions/${question.id}/answers${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`
      const res = await fetch(url, { credentials: "same-origin" })
      if (!res.ok) throw new Error("load")
      const page = (await res.json()) as Page
      const opened = await Promise.all(
        page.answers.map((r) => openRow(r, question.id, vault.openAnswer)),
      )
      setItems((old) => (cursor ? [...old, ...opened] : opened))
      setNext(page.next)
      setLegacy(page.legacy)
    },
    [question.id, vault.openAnswer],
  )

  useEffect(() => {
    if (loaded.current) return
    loaded.current = true
    load(null)
      .then(() => setState("ready"))
      .catch(() => setState("error"))
  }, [load])

  async function loadMore() {
    setMore(true)
    try {
      await load(next)
    } catch {
      setError("Could not load more. Try again.")
    }
    setMore(false)
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(`https://${host}/q/${question.slug}`)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      /* selectable text is there too */
    }
  }

  async function togglePause() {
    setBusy("pause")
    setError(null)
    const res = await fetch(`/api/questions/${question.id}/status`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        status: question.status === "LIVE" ? "PAUSED" : "LIVE",
      }),
    })
    setBusy(null)
    if (!res.ok) return setError("Could not change that.")
    router.refresh()
  }

  async function deleteLegacy() {
    setBusy("legacy")
    setError(null)
    const res = await fetch(`/api/questions/${question.id}/answers?legacy=1`, {
      method: "DELETE",
      credentials: "same-origin",
    })
    setBusy(null)
    if (!res.ok) return setError("Could not delete those answers.")
    setLegacy(0)
    setConfirmLegacy(false)
    router.refresh()
  }

  return (
    <div
      className="card"
      style={{ display: "flex", flexDirection: "column", gap: 16 }}
    >
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 12,
          justifyContent: "space-between",
          alignItems: "flex-start",
        }}
      >
        <h2 className="disp" style={{ fontSize: 22, flex: "1 1 280px" }}>
          {stripStars(question.text)}
        </h2>
        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          {limited ? null : (
            <Link
              className="btn btn-outline"
              href={`/questions/${question.id}/edit`}
              style={{ minHeight: 40 }}
            >
              Edit
            </Link>
          )}
          {limited && question.status === "PAUSED" ? null : (
            <button
              type="button"
              className="btn btn-outline"
              style={{ minHeight: 40 }}
              onClick={togglePause}
              disabled={busy === "pause"}
            >
              {question.status === "LIVE" ? "Pause" : "Resume"}
            </button>
          )}
        </div>
      </div>
      <div className="slug">
        <span className="mono">
          {host}/q/{question.slug}
        </span>
        <button
          type="button"
          className="btn btn-primary"
          style={{ minHeight: 36, padding: "0 14px" }}
          onClick={copy}
        >
          {copied ? "Copied" : "Copy link"}
        </button>
      </div>
      {question.status === "PAUSED" ? (
        <p className="muted" role="status">
          This link is paused. Nobody can answer until you resume it.
        </p>
      ) : null}
      {error ? (
        <div className="form-error" role="alert">
          {error}
        </div>
      ) : null}

      <div style={{ borderTop: "1px solid var(--border)", paddingTop: 6 }}>
        {state === "loading" ? (
          <p className="muted" role="status" style={{ padding: 14 }}>
            Opening your answers…
          </p>
        ) : state === "error" ? (
          <p className="muted" role="alert" style={{ padding: 14 }}>
            Could not load the answers. Reload the page to try again.
          </p>
        ) : items.length === 0 && legacy === 0 ? (
          <p className="muted" style={{ padding: 14 }}>
            No answers yet. Share your link to get the first one.
          </p>
        ) : (
          items.map((a) => {
            const hidden =
              a.ok &&
              matchesFilter(filter.words, a.text, a.name, a.email) &&
              !revealed.has(a.id)
            const name = a.name || "Anonymous"
            return (
              <div key={a.id} style={{ position: "relative" }}>
                <Link
                  className="list-row"
                  href={`/a/${a.id}`}
                  onClick={(e) => {
                    if (hidden) {
                      e.preventDefault()
                      setRevealed((r) => new Set(r).add(a.id))
                    }
                  }}
                  aria-label={
                    hidden
                      ? "Answer hidden by your word filter. Click to show."
                      : undefined
                  }
                >
                  <span className="avatar" aria-hidden="true">
                    {a.ok ? initials(a.name) : "!"}
                  </span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                      <b className={hidden ? "blurred" : undefined}>
                        {a.ok ? name : "Could not open this answer"}
                      </b>
                      {a.email ? (
                        <span
                          className={`muted${hidden ? " blurred" : ""}`}
                          style={{ fontSize: 13 }}
                        >
                          {a.email}
                        </span>
                      ) : null}
                      {a.readAt ? null : (
                        <span className="badge badge-new">New</span>
                      )}
                      {a.replies && a.replies.unread > 0 ? (
                        <span className="badge badge-new">New reply</span>
                      ) : null}
                      <span
                        className="muted"
                        style={{ fontSize: 13, marginLeft: "auto" }}
                      >
                        {shortStamp(new Date(a.createdAt))}
                      </span>
                    </div>
                    {a.ok ? (
                      <div
                        className={hidden ? "blurred" : undefined}
                        style={{ marginTop: 4 }}
                      >
                        {snippet(a.text)}
                      </div>
                    ) : null}
                  </div>
                </Link>
              </div>
            )
          })
        )}
        {next ? (
          <div style={{ padding: "10px 14px" }}>
            <button
              type="button"
              className="btn btn-outline"
              onClick={loadMore}
              disabled={more}
            >
              {more ? "Loading…" : "Show older answers"}
            </button>
          </div>
        ) : null}
      </div>

      {legacy > 0 ? (
        <div className="note note-tint" data-testid="legacy-group">
          <MailIcon size={20} />
          <div>
            <b>
              {legacy} {legacy === 1 ? "answer" : "answers"} from before your
              password reset
            </b>
            <br />
            They are locked with your old key, so they cannot be read here. The
            email copy is the only readable one.{" "}
            {limited ? null : confirmLegacy ? (
              <>
                <button
                  type="button"
                  className="theme-switch"
                  onClick={deleteLegacy}
                  disabled={busy === "legacy"}
                >
                  Yes, delete them
                </button>{" "}
                <button
                  type="button"
                  className="theme-switch"
                  onClick={() => setConfirmLegacy(false)}
                >
                  Keep them
                </button>
              </>
            ) : (
              <button
                type="button"
                className="theme-switch"
                onClick={() => setConfirmLegacy(true)}
              >
                Delete all of them
              </button>
            )}
          </div>
        </div>
      ) : null}

      <Note tone="tint">
        {POLICY.abuseGuidance.short} {POLICY.abuseGuidance.softer}
      </Note>
      <Note icon={<MailIcon size={20} />}>
        Every answer is also in your inbox. That is your backup if you ever lose
        your password.
      </Note>
    </div>
  )
}
