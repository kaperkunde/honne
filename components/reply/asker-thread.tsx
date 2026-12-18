"use client"

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react"

import { Note } from "@/components/note"
import {
  openMessages,
  postJson,
  type OpenedMessage,
  type WireMessage,
} from "@/lib/client/thread"
import { matchesFilter } from "@/lib/client/word-filter"
import {
  THREAD_DIR,
  deriveMailKey,
  fromB64,
  loadSodium,
  sealThreadMessage,
  toB64,
} from "@/lib/crypto"
import { longStamp } from "@/lib/format"
import { CAPS } from "@/lib/limits"
import { POLICY } from "@/lib/policy-copy"

type Server = {
  allowed: boolean
  readable: boolean
  closed: boolean
  endedBySender: boolean
  messages: WireMessage[]
}

/**
 * The asker's side of a thread, under one answer. `replyKey` came out of the
 * sealed answer, so only this browser, unlocked, can read or write the thread.
 * The word filter blurs matching follow-ups, as it does answers.
 */
export function AskerThread({
  answerId,
  replyKey,
  email,
  answererName,
  words,
}: {
  answerId: string
  replyKey: string | undefined
  /** The address the answerer left, read from the opened answer. */
  email: string | undefined
  answererName: string | undefined
  words: readonly string[]
}) {
  const [server, setServer] = useState<Server | null>(null)
  const [messages, setMessages] = useState<OpenedMessage[]>([])
  const [loadFailed, setLoadFailed] = useState(false)
  const [text, setText] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const [revealed, setRevealed] = useState<Set<string>>(new Set())
  const marked = useRef(false)

  const load = useCallback(async () => {
    const res = await fetch(`/api/answers/${answerId}/replies`, {
      credentials: "same-origin",
    })
    if (!res.ok) throw new Error("load")
    const data = (await res.json()) as Server
    setServer(data)
    if (data.allowed && data.readable && replyKey) {
      const sodium = await loadSodium()
      setMessages(openMessages(sodium, fromB64(replyKey), data.messages))
    } else {
      setMessages([])
    }
    return data
  }, [answerId, replyKey])

  useEffect(() => {
    let live = true
    if (!replyKey) return
    void (async () => {
      try {
        const data = await load()
        if (!live || marked.current) return
        // The follow-ups were just shown: they count as opened.
        if (data.messages.some((m) => !m.fromAsker && !m.readAt)) {
          marked.current = true
          void fetch(`/api/answers/${answerId}/replies/read`, {
            method: "POST",
            credentials: "same-origin",
          })
        }
      } catch {
        if (live) setLoadFailed(true)
      }
    })()
    return () => {
      live = false
    }
  }, [answerId, replyKey, load])

  if (!replyKey || (server && !server.allowed)) {
    return <p className="hint">This answer does not allow replies in Honne.</p>
  }
  if (loadFailed) {
    return (
      <p className="hint" role="alert">
        Could not load the replies. Reload to try again.
      </p>
    )
  }
  if (!server) {
    return (
      <p className="muted" role="status">
        Opening the thread…
      </p>
    )
  }

  const them = answererName || "Them"
  const open = server.readable && !server.closed

  async function send(e: FormEvent) {
    e.preventDefault()
    const body = text.trim()
    if (!body || !replyKey) return
    setBusy(true)
    setError(null)
    setStatus(null)
    try {
      const sodium = await loadSodium()
      const ciphertext = sealThreadMessage(
        sodium,
        fromB64(replyKey),
        THREAD_DIR.asker,
        body,
      )
      if (ciphertext.length > CAPS.threadCipherBytes) {
        setError("That reply is too long. Please shorten it a little.")
        return setBusy(false)
      }
      const res = await postJson(`/api/answers/${answerId}/replies`, {
        ciphertext: toB64(ciphertext),
        // The readable copy travels only when the answerer left an address.
        ...(email
          ? {
              mail: {
                to: email,
                text: body,
                // Proves the address is the one the answerer typed; sent only with mail.
                m: toB64(deriveMailKey(sodium, fromB64(replyKey))),
              },
            }
          : {}),
      })
      if (res.status === 201) {
        setText("")
        setStatus(
          email ? `Sent, and emailed to ${email}.` : POLICY.replies.leftNote,
        )
        await load()
      } else if (res.status === 403) {
        setError("Sign in with your password to reply.")
      } else if (res.status === 502) {
        setError(
          "Could not send the email, so the reply was not saved. Your text is still here.",
        )
      } else if (res.status === 429) {
        setError(
          "Too many replies just now. Please try again in a few minutes.",
        )
      } else if (res.status === 409) {
        await load()
        setError(
          res.data.error === "thread_full"
            ? "This thread is full. Nothing more can be posted."
            : "Replies are closed, so nothing was sent.",
        )
      } else {
        setError("Could not send your reply. Your text is still here.")
      }
    } catch {
      setError("Could not send your reply. Your text is still here.")
    }
    setBusy(false)
  }

  async function setClosed(closed: boolean) {
    setBusy(true)
    setError(null)
    setStatus(null)
    try {
      const res = await postJson(`/api/answers/${answerId}/replies/state`, {
        closed,
      })
      if (res.status === 200) await load()
      else if (res.status === 403)
        setError("Sign in with your password to reopen replies.")
      else if (res.status === 409) {
        await load()
        setError("They ended this thread, so it cannot be reopened.")
      } else setError("Could not change that.")
    } catch {
      setError("Could not change that.")
    }
    setBusy(false)
  }

  return (
    <section
      className="card"
      aria-label="Replies"
      style={{ display: "flex", flexDirection: "column", gap: 14 }}
    >
      <h2 className="disp" style={{ fontSize: 20 }}>
        Replies
      </h2>
      {!server.readable ? (
        <Note tone="tint">
          This answer came before your password reset, so its thread is locked
          with your old key and cannot be read here.
        </Note>
      ) : null}
      {messages.length === 0 && server.readable ? (
        <p className="muted">No replies yet.</p>
      ) : null}
      {messages.map((m) => {
        const hidden =
          !m.fromAsker &&
          m.text !== null &&
          matchesFilter(words, m.text) &&
          !revealed.has(m.id)
        return (
          <div key={m.id} data-testid="thread-message">
            <div className="eyebrow">{m.fromAsker ? "You" : them}</div>
            <div
              className={`quote${hidden ? " blurred" : ""}`}
              style={{ marginTop: 6 }}
              onClick={
                hidden
                  ? () => setRevealed((r) => new Set(r).add(m.id))
                  : undefined
              }
              role={hidden ? "button" : undefined}
              tabIndex={hidden ? 0 : undefined}
              onKeyDown={
                hidden
                  ? (e) =>
                      (e.key === "Enter" || e.key === " ") &&
                      setRevealed((r) => new Set(r).add(m.id))
                  : undefined
              }
              aria-label={
                hidden
                  ? "Hidden by your word filter. Click to show."
                  : undefined
              }
            >
              {m.text === null ? (
                <p>This message could not be opened.</p>
              ) : (
                m.text.split(/\n{2,}/).map((p, i) => (
                  <p
                    key={i}
                    style={{ marginTop: i ? 12 : 0, whiteSpace: "pre-line" }}
                  >
                    {p}
                  </p>
                ))
              )}
            </div>
            <div className="muted" style={{ fontSize: 13.5, marginTop: 4 }}>
              {longStamp(new Date(m.createdAt))}
            </div>
          </div>
        )
      })}

      {server.endedBySender ? (
        <Note tone="tint">They ended this thread.</Note>
      ) : server.closed ? (
        <Note tone="tint">Replies are closed on this answer.</Note>
      ) : null}

      {open ? (
        <form
          onSubmit={send}
          style={{ display: "flex", flexDirection: "column", gap: 10 }}
          noValidate
        >
          <div className="field">
            <label className="label" htmlFor="asker-reply">
              Your reply
            </label>
            <textarea
              id="asker-reply"
              className="input textarea"
              value={text}
              maxLength={CAPS.answerText}
              onChange={(e) => setText(e.target.value)}
              disabled={busy}
            />
          </div>
          <p className="hint">
            {email
              ? POLICY.replies.askerEmailedCopy.replaceAll("{email}", email)
              : POLICY.replies.askerNoEmail}
          </p>
          <div>
            <button className="btn btn-primary" type="submit" disabled={busy}>
              Send reply
            </button>
          </div>
        </form>
      ) : null}

      {status ? (
        <p role="status" className="muted">
          {status}
        </p>
      ) : null}
      {error ? (
        <div className="form-error" role="alert">
          {error}
        </div>
      ) : null}

      {server.readable && !server.endedBySender ? (
        <div>
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => setClosed(!server.closed)}
            disabled={busy}
          >
            {server.closed ? "Reopen replies" : "Close replies"}
          </button>
        </div>
      ) : null}
    </section>
  )
}
