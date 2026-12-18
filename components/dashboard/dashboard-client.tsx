"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useState } from "react"

import { LockCard } from "@/components/lock-card"
import { stripStars } from "@/lib/questions/og-text"
import type { QuestionSummary } from "@/lib/questions/service"
import { dayLabel } from "@/lib/format"
import { useVault } from "@/lib/vault/use-vault"

import { AnswersPanel } from "./answers-panel"

/**
 * The dashboard body. Locked (new device, passkey sign-in, magic link): the
 * lock card. Unlocked: the questions on the left, the selected question's
 * answers (opened in this browser) on the right.
 */
export function DashboardClient({
  questions,
  selectedId,
  host,
  limited,
}: {
  questions: QuestionSummary[]
  selectedId: string | null
  host: string
  limited: boolean
}) {
  const vault = useVault()
  const router = useRouter()
  const [picked, setPicked] = useState<string | null>(selectedId)
  const selected =
    questions.find((q) => q.id === picked) ?? questions[0] ?? null

  if (!vault.ready) {
    return (
      <p className="muted" role="status" style={{ marginTop: 24 }}>
        Checking this device…
      </p>
    )
  }
  if (vault.status === "locked") {
    return <LockCard onUnlocked={() => router.refresh()} />
  }
  return (
    <div
      className="cols"
      style={{ gap: 28, alignItems: "flex-start", paddingTop: 8 }}
    >
      <section
        style={{ flex: "1 1 340px", maxWidth: 420 }}
        aria-label="Your questions"
      >
        <div
          className="row"
          style={{ justifyContent: "space-between", marginBottom: 10 }}
        >
          <h1 className="disp" style={{ fontSize: 26 }}>
            Your questions
          </h1>
          <span className="muted" style={{ fontSize: 14 }}>
            {questions.length}
          </span>
        </div>
        {questions.length === 0 ? (
          <div
            className="card"
            style={{ display: "flex", flexDirection: "column", gap: 12 }}
          >
            <p className="muted">You have not asked anything yet.</p>
            {limited ? null : (
              <Link className="btn btn-primary" href="/questions/new">
                Ask your first question
              </Link>
            )}
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {questions.map((q) => (
              <button
                key={q.id}
                type="button"
                className={`list-row${selected?.id === q.id ? " on" : ""}`}
                style={{
                  width: "100%",
                  textAlign: "left",
                  background: selected?.id === q.id ? undefined : "none",
                  font: "inherit",
                  cursor: "pointer",
                }}
                aria-pressed={selected?.id === q.id}
                onClick={() => {
                  setPicked(q.id)
                  try {
                    history.replaceState(null, "", `/dashboard?q=${q.id}`)
                  } catch {
                    /* the address bar is a nicety */
                  }
                }}
              >
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 700, lineHeight: 1.35 }}>
                    {stripStars(q.text)}
                  </div>
                  <div
                    className="muted"
                    style={{ fontSize: 13.5, marginTop: 4 }}
                  >
                    {q.answers} {q.answers === 1 ? "answer" : "answers"}
                    {q.lastAnswerAt
                      ? ` · last ${dayLabel(new Date(q.lastAnswerAt))}`
                      : ""}
                  </div>
                </div>
                {q.unread > 0 ? (
                  <span className="badge badge-new">{q.unread} new</span>
                ) : null}
                {q.unreadReplies > 0 ? (
                  <span className="badge badge-new">
                    {q.unreadReplies} new{" "}
                    {q.unreadReplies === 1 ? "reply" : "replies"}
                  </span>
                ) : null}
                {q.status === "PAUSED" ? (
                  <span className="badge">Paused</span>
                ) : null}
              </button>
            ))}
          </div>
        )}
      </section>
      <section style={{ flex: "2 1 460px", minWidth: 0 }} aria-label="Answers">
        {selected ? (
          <AnswersPanel
            key={selected.id}
            question={selected}
            host={host}
            limited={limited}
          />
        ) : (
          <div className="card">
            <p className="muted">Pick a question to read its answers here.</p>
          </div>
        )}
      </section>
    </div>
  )
}
