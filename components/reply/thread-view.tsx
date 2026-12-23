"use client"

import Link from "next/link"
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react"

import { Note } from "@/components/note"
import { ReportLink } from "@/components/report-link"
import { ReportProblem } from "@/components/report-problem"
import { ThemeSwitch } from "@/components/theme-switch"
import {
  openMessages,
  postJson,
  type OpenedMessage,
  type WireMessage,
} from "@/lib/client/thread"
import {
  THREAD_DIR,
  deriveThread,
  fromB64,
  loadSodium,
  openThreadMessage,
  sealThreadMessage,
  secretFromHash,
  toB64,
} from "@/lib/crypto"
import { longStamp } from "@/lib/format"
import { CAPS } from "@/lib/limits"
import { POLICY } from "@/lib/policy-copy"
import { stripStars } from "@/lib/questions/og-text"
import { replyReportUrl } from "@/lib/report"

type ThreadState = "open" | "closed" | "ended" | "paused" | "unreadable"

type View = {
  answerId: string
  sentAt: string
  question: { text: string; askerName: string }
  state: ThreadState
  notify: boolean
  ownCopy: string
  messages: WireMessage[]
}

type Loaded = {
  view: View
  own: string | null
  messages: OpenedMessage[]
}

type Phase = "start" | "no-link" | "loading" | "ready" | "gone" | "error"

const TOO_MANY =
  "Too many tries from here just now. Please try again in a few minutes."
const SEND_FAILED =
  "Could not send your reply. Your text is still here, so please try again."

/**
 * The answerer's side of a thread. The secret in the link's fragment is read
 * here, turned into the lookup token and the thread key in this browser, and
 * kept in memory only: nothing goes to storage, a cookie or a URL. The server
 * gets the lookup token in a POST body and stores ciphertext.
 */
export function ThreadView({
  abuseEmail,
  siteUrl,
}: {
  abuseEmail: string
  siteUrl: string
}) {
  const [phase, setPhase] = useState<Phase>("start")
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [text, setText] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmEnd, setConfirmEnd] = useState(false)
  const [checked, setChecked] = useState(false)
  const keys = useRef<{ lookup: string; key: Uint8Array } | null>(null)

  const load = useCallback(async (): Promise<
    "ok" | "gone" | "limited" | "error"
  > => {
    const k = keys.current
    if (!k) return "error"
    const res = await postJson("/api/r/open", { lookup: k.lookup })
    if (res.status === 404) return "gone"
    if (res.status === 429) return "limited"
    if (res.status !== 200) return "error"
    const view = res.data as unknown as View
    const sodium = await loadSodium()
    let own: string | null = null
    try {
      own = openThreadMessage(
        sodium,
        k.key,
        THREAD_DIR.ownCopy,
        fromB64(view.ownCopy),
      )
    } catch {
      own = null
    }
    setLoaded({
      view,
      own,
      messages: openMessages(sodium, k.key, view.messages),
    })
    return "ok"
  }, [])

  useEffect(() => {
    let live = true
    void (async () => {
      // The fragment stays in the address bar so the page can be bookmarked and reloaded.
      const secret = secretFromHash(window.location.hash)
      if (!secret) return live && setPhase("no-link")
      setPhase("loading")
      try {
        const sodium = await loadSodium()
        const t = deriveThread(sodium, secret)
        keys.current = { lookup: toB64(t.lookup), key: t.key }
        const result = await load()
        if (!live) return
        if (result === "ok") setPhase("ready")
        else if (result === "gone") setPhase("gone")
        else {
          setError(result === "limited" ? TOO_MANY : null)
          setPhase("error")
        }
      } catch {
        if (live) setPhase("error")
      }
    })()
    return () => {
      live = false
    }
  }, [load])

  async function refresh() {
    setError(null)
    setBusy(true)
    try {
      const result = await load()
      if (result === "gone") setPhase("gone")
      else if (result === "limited") setError(TOO_MANY)
      else if (result === "error")
        setError("Could not load the thread. Try again.")
      else setChecked(true)
    } catch {
      setError("Could not load the thread. Try again.")
    }
    setBusy(false)
  }

  async function send(e: FormEvent) {
    e.preventDefault()
    const k = keys.current
    if (!k || !loaded) return
    const body = text.trim()
    if (!body) return setError("Write your reply first.")
    setError(null)
    setBusy(true)
    try {
      const sodium = await loadSodium()
      const ciphertext = sealThreadMessage(
        sodium,
        k.key,
        THREAD_DIR.answerer,
        body,
      )
      if (ciphertext.length > CAPS.threadCipherBytes) {
        setError("That reply is too long. Please shorten it a little.")
        return setBusy(false)
      }
      let notify = loaded.view.notify
      for (let attempt = 0; attempt < 3; attempt++) {
        const res = await postJson("/api/r/messages", {
          lookup: k.lookup,
          ciphertext: toB64(ciphertext),
          // The readable copy travels only when the asker has notifications on.
          ...(notify ? { mail: { text: body } } : {}),
        })
        if (res.status === 201) {
          setText("")
          setChecked(false)
          await load()
          return setBusy(false)
        }
        if (res.status === 409 && res.data.error === "stale") {
          const now = res.data.notify === true
          if (now && !notify) {
            // Notifications were just turned on: show the note about the emailed copy
            // before anything readable leaves this browser.
            await load()
            setError(
              "The email setting for this question has just changed, so your reply would also be emailed. Read the note under the box, then press Send again.",
            )
            return setBusy(false)
          }
          notify = now
          continue
        }
        if (res.status === 409) {
          // closed, ended, paused, unreadable or full: show the state as it is now.
          await load()
          if (res.data.error === "thread_full")
            setError("This thread is full. Nothing more can be posted.")
          return setBusy(false)
        }
        if (res.status === 404) {
          setPhase("gone")
          return setBusy(false)
        }
        if (res.status === 429) {
          setError(TOO_MANY)
          return setBusy(false)
        }
        break
      }
      setError(SEND_FAILED)
    } catch {
      setError(SEND_FAILED)
    }
    setBusy(false)
  }

  async function end() {
    const k = keys.current
    if (!k) return
    setBusy(true)
    setError(null)
    try {
      const res = await postJson("/api/r/end", { lookup: k.lookup })
      if (res.status === 404) setPhase("gone")
      else if (res.status !== 200)
        setError("Could not end the thread. Try again.")
      else {
        setConfirmEnd(false)
        await load()
      }
    } catch {
      setError("Could not end the thread. Try again.")
    }
    setBusy(false)
  }

  const asker = loaded?.view.question.askerName || "The person who asked"
  const report = loaded
    ? replyReportUrl({
        to: abuseEmail,
        siteUrl,
        answerId: loaded.view.answerId,
      })
    : null

  return (
    <>
      <main style={{ paddingTop: 20 }}>
        {phase === "start" || phase === "loading" ? (
          <p className="muted" role="status">
            Opening your thread…
          </p>
        ) : phase === "no-link" ? (
          <div className="card" role="status">
            <h1 className="disp" style={{ fontSize: 24 }}>
              Your thread
            </h1>
            <p className="muted" style={{ marginTop: 8 }}>
              Open the private reply link you saved when you sent your answer.
            </p>
          </div>
        ) : phase === "gone" ? (
          <div className="card" role="status">
            <h1 className="disp" style={{ fontSize: 24 }}>
              This thread is no longer here
            </h1>
            <p className="muted" style={{ marginTop: 8 }}>
              This thread is no longer here. The answer may have been deleted.
            </p>
          </div>
        ) : phase === "error" || !loaded ? (
          <div className="card" role="alert">
            <p>{error ?? "Could not load your thread. Reload to try again."}</p>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            <div>
              <div className="eyebrow">
                {loaded.view.question.askerName
                  ? `${loaded.view.question.askerName} asked`
                  : "Someone asked"}
              </div>
              <h1
                className="disp"
                style={{ fontSize: "clamp(26px,5cqw,36px)", marginTop: 10 }}
              >
                {stripStars(loaded.view.question.text)}
              </h1>
            </div>

            <StateNote state={loaded.view.state} asker={asker} />

            <article
              className="card"
              style={{ display: "flex", flexDirection: "column", gap: 10 }}
            >
              <div className="eyebrow">You wrote</div>
              <div className="quote">
                {loaded.own === null ? (
                  <p>This message could not be opened.</p>
                ) : (
                  loaded.own.split(/\n{2,}/).map((p, i) => (
                    <p
                      key={i}
                      style={{ marginTop: i ? 12 : 0, whiteSpace: "pre-line" }}
                    >
                      {p}
                    </p>
                  ))
                )}
              </div>
              <div className="muted" style={{ fontSize: 13.5 }}>
                {longStamp(new Date(loaded.view.sentAt))}
              </div>
            </article>

            {loaded.messages.length > 0 ? (
              <ol
                aria-label="Messages"
                style={{
                  listStyle: "none",
                  padding: 0,
                  margin: 0,
                  display: "flex",
                  flexDirection: "column",
                  gap: 14,
                }}
              >
                {loaded.messages.map((m) => (
                  <li key={m.id} className="card" style={{ padding: 18 }}>
                    <div className="eyebrow">{m.fromAsker ? asker : "You"}</div>
                    <div className="quote" style={{ marginTop: 8 }}>
                      {m.text === null ? (
                        <p>This message could not be opened.</p>
                      ) : (
                        m.text.split(/\n{2,}/).map((p, i) => (
                          <p
                            key={i}
                            style={{
                              marginTop: i ? 12 : 0,
                              whiteSpace: "pre-line",
                            }}
                          >
                            {p}
                          </p>
                        ))
                      )}
                    </div>
                    <div
                      className="muted"
                      style={{ fontSize: 13.5, marginTop: 8 }}
                    >
                      {longStamp(new Date(m.createdAt))}
                    </div>
                  </li>
                ))}
              </ol>
            ) : null}

            {loaded.view.state === "open" ? (
              <form
                className="card"
                style={{ display: "flex", flexDirection: "column", gap: 12 }}
                onSubmit={send}
                noValidate
              >
                <div className="field">
                  <label className="label" htmlFor="reply">
                    Your reply
                  </label>
                  <textarea
                    id="reply"
                    className="input textarea"
                    value={text}
                    maxLength={CAPS.answerText}
                    onChange={(e) => setText(e.target.value)}
                    disabled={busy}
                  />
                </div>
                {loaded.view.notify ? (
                  <p className="hint">
                    {POLICY.replies.followupEmailed.replaceAll(
                      "{asker}",
                      asker,
                    )}
                  </p>
                ) : null}
                <div>
                  <button
                    className="btn btn-primary"
                    type="submit"
                    disabled={busy}
                  >
                    Send reply
                  </button>
                </div>
              </form>
            ) : null}

            {error ? (
              <div className="form-error" role="alert">
                {error}
              </div>
            ) : null}

            <div className="row" style={{ gap: 12, flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn btn-outline"
                onClick={refresh}
                disabled={busy}
              >
                Check for new replies
              </button>
              {checked ? (
                <span className="muted" role="status">
                  Up to date.
                </span>
              ) : null}
              {loaded.view.state !== "ended" ? (
                confirmEnd ? (
                  <>
                    <button
                      type="button"
                      className="btn btn-outline"
                      style={{ color: "var(--destructive)" }}
                      onClick={end}
                      disabled={busy}
                    >
                      Yes, end this thread
                    </button>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => setConfirmEnd(false)}
                    >
                      Keep it
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="btn"
                    style={{ marginLeft: "auto" }}
                    onClick={() => setConfirmEnd(true)}
                  >
                    End this thread
                  </button>
                )
              ) : null}
            </div>
            {confirmEnd ? (
              <p className="hint">{POLICY.replies.endThread}</p>
            ) : null}
            <p className="hint">{POLICY.replies.pageLinkOnly}</p>
          </div>
        )}
      </main>
      <footer className="foot" style={{ marginTop: 48 }}>
        <div className="foot-links">
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
          {report ? (
            <ReportLink href={report}>Report a reply</ReportLink>
          ) : null}
          <ReportProblem />
          <ThemeSwitch />
        </div>
        <div>Run by Kaperkunde. Open source.</div>
      </footer>
    </>
  )
}

function StateNote({ state, asker }: { state: ThreadState; asker: string }) {
  if (state === "open") return null
  const text =
    state === "closed"
      ? `${asker} closed this thread. You can still read it.`
      : state === "ended"
        ? "You ended this thread."
        : state === "paused"
          ? "This question is paused, so replies are not being taken right now."
          : `${asker} can no longer read this thread. You can still read it here.`
  return <Note tone="tint">{text}</Note>
}
