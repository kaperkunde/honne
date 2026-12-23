"use client"

import { track } from "@kaperkunde/stats/client"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useState, useSyncExternalStore } from "react"

import { LockCard } from "@/components/lock-card"
import { LinkIcon, MailIcon } from "@/components/icons"
import { Note } from "@/components/note"
import { AskerThread } from "@/components/reply/asker-thread"
import { openRow, initials, type OpenedAnswer } from "@/lib/client/answers"
import { tokenFromHash } from "@/lib/client/magic"
import { matchesFilter, useWordFilter } from "@/lib/client/word-filter"
import { FEEDBACK_HELP } from "@/lib/feedback-help"
import { longStamp } from "@/lib/format"
import { POLICY } from "@/lib/policy-copy"
import { stripStars } from "@/lib/questions/og-text"
import { answerReportUrl, mailto } from "@/lib/report"
import { useVault } from "@/lib/vault/use-vault"

type Fetched = {
  id: string
  readable: boolean
  ciphertext: string | null
  createdAt: string
  readAt: string | null
  question: { id: string; slug: string; text: string; createdAt: string }
  newerId: string | null
  olderId: string | null
  position: number | null
  total: number
}

const noop = () => () => {}

/** One answer: opened in this browser, with prev/next, reply, delete and report. */
export function AnswerView({
  answerId,
  limited,
  abuseEmail,
  siteUrl,
}: {
  answerId: string
  limited: boolean
  abuseEmail: string
  siteUrl: string
}) {
  const router = useRouter()
  const vault = useVault()
  const filter = useWordFilter()
  const [data, setData] = useState<Fetched | null>(null)
  const [opened, setOpened] = useState<OpenedAnswer | null>(null)
  const [state, setState] = useState<"loading" | "ready" | "missing" | "error">(
    "loading",
  )
  const [reveal, setReveal] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const unlocked = vault.ready && vault.status === "unlocked"
  const locked = vault.ready && vault.status === "locked"

  useEffect(() => {
    if (!unlocked) return
    let live = true
    void (async () => {
      try {
        const res = await fetch(`/api/answers/${answerId}`, {
          credentials: "same-origin",
        })
        if (res.status === 404) return live && setState("missing")
        if (!res.ok) return live && setState("error")
        const d = (await res.json()) as Fetched
        const row =
          d.readable && d.ciphertext
            ? await openRow(
                {
                  id: d.id,
                  createdAt: d.createdAt,
                  readAt: d.readAt,
                  ciphertext: d.ciphertext,
                },
                d.question.id,
                vault.openAnswer,
              )
            : null
        if (!live) return
        setData(d)
        setOpened(row)
        setState("ready")
        if (row?.ok && !d.readAt) {
          void fetch(`/api/answers/${answerId}/read`, {
            method: "POST",
            credentials: "same-origin",
          })
        }
      } catch {
        if (live) setState("error")
      }
    })()
    return () => {
      live = false
    }
  }, [unlocked, answerId, vault.openAnswer])

  async function remove() {
    setBusy(true)
    const res = await fetch(`/api/answers/${answerId}`, {
      method: "DELETE",
      credentials: "same-origin",
    })
    if (!res.ok) {
      setBusy(false)
      return setError("Could not delete this answer.")
    }
    router.push(data ? `/dashboard?q=${data.question.id}` : "/dashboard")
    router.refresh()
  }

  const banner = limited ? (
    <div className="note note-tint" style={{ marginTop: 4 }}>
      <LinkIcon size={20} />
      <span>
        You are signed in with the link from your email, on this device. It is a
        shortcut, not a key.
      </span>
    </div>
  ) : null

  if (!vault.ready) {
    return (
      <p className="muted" role="status">
        Checking this device…
      </p>
    )
  }
  if (locked) {
    return (
      <>
        {banner}
        <div style={{ marginTop: 24 }}>
          <LockCard
            variant="answer"
            heading="Enter your password to read this here"
            onUnlocked={() => router.refresh()}
          />
        </div>
      </>
    )
  }
  if (state === "missing") {
    return (
      <div className="card" style={{ marginTop: 24 }}>
        <h1 className="disp" style={{ fontSize: 24 }}>
          This answer is not here any more
        </h1>
        <p className="muted" style={{ marginTop: 8 }}>
          It may have been deleted.{" "}
          <Link href="/dashboard">Back to your questions</Link>
        </p>
      </div>
    )
  }
  if (state !== "ready" || !data) {
    return (
      <p className="muted" role="status">
        {state === "error"
          ? "Could not load this answer. Reload to try again."
          : "Opening your answer…"}
      </p>
    )
  }

  const q = data.question
  const when = longStamp(new Date(data.createdAt))
  const report = answerReportUrl({
    to: abuseEmail,
    siteUrl,
    answerId: data.id,
    slug: q.slug,
    createdAt: new Date(data.createdAt),
  })
  const hidden =
    !!opened?.ok &&
    matchesFilter(filter.words, opened.text, opened.name, opened.email) &&
    !reveal
  const name = opened?.name || "Anonymous"

  return (
    <>
      {banner}
      <div
        style={{
          paddingTop: 24,
          display: "flex",
          flexDirection: "column",
          gap: 20,
        }}
      >
        <Link
          href={`/dashboard?q=${q.id}`}
          style={{
            fontSize: 14,
            fontWeight: 600,
            display: "inline-flex",
            alignItems: "center",
            minHeight: 36,
          }}
        >
          ← {stripStars(q.text)}
        </Link>

        <article
          className="card"
          style={{
            padding: "clamp(20px,4cqw,32px)",
            display: "flex",
            flexDirection: "column",
            gap: 18,
          }}
        >
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: 12,
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <div className="row" style={{ gap: 12 }}>
              <span
                className="avatar"
                style={{ width: 44, height: 44, fontSize: 16 }}
                aria-hidden="true"
              >
                {opened?.ok ? initials(opened.name) : "!"}
              </span>
              <div className={hidden ? "blurred" : undefined}>
                <div style={{ fontWeight: 700, fontSize: 17 }}>
                  {opened?.ok ? name : "Locked with your old key"}
                </div>
                {opened?.email ? (
                  <div className="muted" style={{ fontSize: 14 }}>
                    {opened.email}
                  </div>
                ) : null}
                {opened?.ok && !opened.name && !opened.email ? (
                  <div className="muted" style={{ fontSize: 14 }}>
                    No name or email given
                  </div>
                ) : null}
              </div>
            </div>
            <div style={{ textAlign: "right" }}>
              {data.readAt ? null : (
                <span className="badge badge-new">New</span>
              )}
              <div className="muted" style={{ fontSize: 13.5, marginTop: 4 }}>
                {when}
              </div>
            </div>
          </div>

          {opened?.ok ? (
            <div
              className={`quote${hidden ? " blurred" : ""}`}
              onClick={hidden ? () => setReveal(true) : undefined}
              role={hidden ? "button" : undefined}
              tabIndex={hidden ? 0 : undefined}
              onKeyDown={
                hidden
                  ? (e) =>
                      (e.key === "Enter" || e.key === " ") && setReveal(true)
                  : undefined
              }
              aria-label={
                hidden
                  ? "Hidden by your word filter. Click to show."
                  : undefined
              }
            >
              {opened.text.split(/\n{2,}/).map((p, i) => (
                <p
                  key={i}
                  style={{ marginTop: i ? 12 : 0, whiteSpace: "pre-line" }}
                >
                  {p}
                </p>
              ))}
            </div>
          ) : (
            <Note tone="tint" icon={<MailIcon size={20} />}>
              {data.readable
                ? "This answer could not be opened. The email copy is the only readable one."
                : "This answer came before your password reset, so it is locked with your old key and cannot be read here. The email copy is the only readable one."}
            </Note>
          )}

          {opened?.ok ? (
            <p style={{ fontSize: 14 }}>
              {FEEDBACK_HELP.prompt}{" "}
              <Link className="link" href={FEEDBACK_HELP.path}>
                {FEEDBACK_HELP.linkText}
              </Link>
            </p>
          ) : null}

          {error ? (
            <div className="form-error" role="alert">
              {error}
            </div>
          ) : null}
          <div className="row" style={{ gap: 12, flexWrap: "wrap" }}>
            {opened?.email ? (
              <a
                className="btn btn-primary"
                href={mailto(opened.email, `Re: ${stripStars(q.text)}`, "")}
              >
                <MailIcon size={16} />
                Reply by email
              </a>
            ) : null}
            {confirm ? (
              <>
                <button
                  type="button"
                  className="btn btn-outline"
                  style={{ color: "var(--destructive)" }}
                  onClick={remove}
                  disabled={busy}
                >
                  Yes, delete this answer
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() => setConfirm(false)}
                >
                  Keep it
                </button>
              </>
            ) : (
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => setConfirm(true)}
              >
                Delete
              </button>
            )}
            <a
              className="btn"
              href={report}
              onClick={() => track("report_clicked")}
              style={{
                marginLeft: "auto",
                color: "var(--muted-foreground)",
                textDecoration: "underline",
              }}
            >
              Report abuse
            </a>
          </div>
          <p className="hint">{POLICY.abuseGuidance.short}</p>
          {opened?.email ? (
            <p className="hint">{POLICY.replies.mailtoHint}</p>
          ) : null}
        </article>

        {opened?.ok ? (
          <AskerThread
            answerId={data.id}
            replyKey={opened.replyKey}
            email={opened.email}
            answererName={opened.name}
            words={filter.words}
          />
        ) : null}

        {data.position ? (
          <div
            className="row"
            style={{
              justifyContent: "space-between",
              gap: 12,
              flexWrap: "wrap",
            }}
          >
            {data.newerId ? (
              <Link className="btn btn-outline" href={`/a/${data.newerId}`}>
                ← Previous
              </Link>
            ) : (
              <span />
            )}
            <span className="muted" style={{ fontSize: 14 }}>
              {data.position} of {data.total}
            </span>
            {data.olderId ? (
              <Link className="btn btn-outline" href={`/a/${data.olderId}`}>
                Next →
              </Link>
            ) : (
              <span />
            )}
          </div>
        ) : null}
      </div>
    </>
  )
}

/** For visitors with no session: the magic-link exchange runs, otherwise a sign-in prompt. */
export function SignedOutAnswer({ answerId }: { answerId: string }) {
  const hasToken = useSyncExternalStore(
    noop,
    () => tokenFromHash(window.location.hash) !== null,
    () => false,
  )
  if (hasToken) return null
  return (
    <div
      className="card"
      style={{
        marginTop: 24,
        display: "flex",
        flexDirection: "column",
        gap: 12,
      }}
    >
      <h1 className="disp" style={{ fontSize: 24 }}>
        Sign in to read this answer
      </h1>
      <p className="muted">
        Answers can only be opened by the person who asked.
      </p>
      <div>
        <Link
          className="btn btn-primary"
          href={`/sign-in?next=${encodeURIComponent(`/a/${answerId}`)}`}
        >
          Sign in
        </Link>
      </div>
    </div>
  )
}
