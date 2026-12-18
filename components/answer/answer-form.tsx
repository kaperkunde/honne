"use client"

import Link from "next/link"
import { useState, type FormEvent } from "react"

import { CheckIcon, PersonIcon } from "@/components/icons"
import { Note } from "@/components/note"
import {
  THREAD_DIR,
  deriveMailKey,
  deriveThread,
  dummyMailTag,
  fromB64,
  mailTag,
  loadSodium,
  newReplySecret,
  replyUrl,
  sealAnswer,
  sealThreadMessage,
  toB64,
} from "@/lib/crypto"
import { CAPS } from "@/lib/limits"
import { POLICY } from "@/lib/policy-copy"

export type AnswerTarget = {
  slug: string
  questionId: string
  askerName: string
  requireName: boolean
  publicKey: string
  epoch: number
  notify: boolean
}

type Phase = "form" | "sending" | "success"

async function postAnswer(
  slug: string,
  body: unknown,
): Promise<{ status: number; data: Record<string, unknown> }> {
  const res = await fetch(`/api/q/${slug}/answers`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
  return {
    status: res.status,
    data: (await res.json().catch(() => ({}))) as Record<string, unknown>,
  }
}

/**
 * The answer form. The answer is sealed here, in the browser, to the asker's
 * public key; the server only ever stores ciphertext. If the asker rotated
 * their key (409) the form fetches the new one and seals again.
 */
export function AnswerForm({ target }: { target: AnswerTarget }) {
  const [phase, setPhase] = useState<Phase>("form")
  const [text, setText] = useState("")
  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [gone, setGone] = useState(false)
  const [sentAnon, setSentAnon] = useState(true)
  const [allowReplies, setAllowReplies] = useState(false)
  // The private reply link lives in this state and nowhere else: not in storage, not in a cookie.
  const [replyLink, setReplyLink] = useState<string | null>(null)
  const [sentEmail, setSentEmail] = useState(false)
  const [copied, setCopied] = useState(false)
  const who = target.askerName || "the person who asked"
  const anonymous = !name.trim() && !email.trim()

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!text.trim()) return setError("Write your answer first.")
    if (target.requireName && !name.trim())
      return setError("Please add your name. This question asks for one.")
    setPhase("sending")
    try {
      const sodium = await loadSodium()
      let { publicKey, epoch, notify } = target
      // One link secret per submit, kept across the retry below. It is never sent.
      const secret = allowReplies ? newReplySecret(sodium) : null
      const thread = secret ? deriveThread(sodium, secret) : null
      const payload = {
        q: target.questionId,
        text,
        ...(name.trim() ? { name: name.trim() } : {}),
        ...(email.trim() ? { email: email.trim() } : {}),
        ...(thread ? { reply: { k: toB64(thread.key) } } : {}),
      }
      // What the server keeps for the thread: the hash of the lookup token, the
      // answerer's own copy (only the link opens it) and a tag that ties emailed
      // replies to this address. With no address the tag is random, so its
      // presence says nothing.
      const reply = thread
        ? {
            lookupHash: toB64(thread.lookupHash),
            ownCopy: sealThreadMessage(
              sodium,
              thread.key,
              THREAD_DIR.ownCopy,
              text,
            ),
            mailTag: email.trim()
              ? mailTag(sodium, deriveMailKey(sodium, thread.key), email.trim())
              : dummyMailTag(sodium),
          }
        : null
      if (reply && reply.ownCopy.length > CAPS.threadCipherBytes) {
        setError("That answer is too long. Please shorten it a little.")
        return setPhase("form")
      }
      for (let attempt = 0; attempt < 3; attempt++) {
        const sealed = sealAnswer(sodium, payload, fromB64(publicKey))
        if (sealed.length > CAPS.ciphertextBytes) {
          setError("That answer is too long. Please shorten it a little.")
          return setPhase("form")
        }
        const res = await postAnswer(target.slug, {
          epoch,
          ciphertext: toB64(sealed),
          ...(reply
            ? {
                reply: {
                  lookupHash: reply.lookupHash,
                  ownCopy: toB64(reply.ownCopy),
                  mailTag: toB64(reply.mailTag),
                },
              }
            : {}),
          ...(notify
            ? {
                mail: {
                  text,
                  ...(payload.name ? { name: payload.name } : {}),
                  ...(payload.email ? { email: payload.email } : {}),
                },
              }
            : {}),
        })
        if (res.status === 201) {
          setSentAnon(anonymous)
          setSentEmail(email.trim() !== "")
          setReplyLink(secret ? replyUrl(location.origin, secret) : null)
          setText("")
          return setPhase("success")
        }
        if (res.status === 409) {
          const fresh = await fetch(`/api/q/${target.slug}`, {
            credentials: "same-origin",
          })
          if (!fresh.ok) break
          const k = (await fresh.json()) as {
            publicKey: string
            epoch: number
            notify: boolean
          }
          ;({ publicKey, epoch, notify } = k)
          continue
        }
        if (res.status === 404) {
          setGone(true)
          return setPhase("form")
        }
        if (res.status === 429) {
          setError(
            "Too many answers from here just now. Please try again in a few minutes.",
          )
          return setPhase("form")
        }
        if (res.status === 400 && res.data.error === "name_required") {
          setError("Please add your name. This question asks for one.")
          return setPhase("form")
        }
        break
      }
      setError(
        "Could not send your answer. Your text is still here, so please try again.",
      )
    } catch {
      setError(
        "Could not send your answer. Your text is still here, so please try again.",
      )
    }
    setPhase("form")
  }

  if (gone) {
    return (
      <div className="card" role="status">
        <h2 className="disp" style={{ fontSize: 22 }}>
          This question is not taking answers
        </h2>
        <p className="muted" style={{ marginTop: 8 }}>
          Your text is not sent. The person who asked may have paused the link
          or made a new one.
        </p>
      </div>
    )
  }

  async function copyLink() {
    if (!replyLink) return
    try {
      await navigator.clipboard.writeText(replyLink)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      /* the field is selectable too */
    }
  }

  if (phase === "success") {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
        <div style={{ textAlign: "center" }}>
          <span
            style={{
              display: "inline-flex",
              width: 64,
              height: 64,
              borderRadius: "50%",
              background: "var(--tint)",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <CheckIcon size={32} stroke="var(--primary)" />
          </span>
          <h1
            className="disp"
            style={{ fontSize: "clamp(30px,5.5cqw,42px)", marginTop: 16 }}
          >
            Sent. Thank you for being honest.
          </h1>
          <p
            className="muted"
            style={{
              fontSize: 18,
              marginTop: 10,
              maxWidth: 520,
              marginInline: "auto",
            }}
          >
            {target.notify
              ? `${target.askerName || "They"} will get your answer by email.`
              : `${target.askerName || "They"} can read your answer in Honne.`}{" "}
            {sentAnon
              ? `You left no name or email, so ${target.askerName || "they"} will not know it was you.`
              : ""}
          </p>
        </div>
        {replyLink ? (
          <div
            className="card"
            style={{ display: "flex", flexDirection: "column", gap: 12 }}
          >
            <h2 className="disp" style={{ fontSize: 22 }}>
              Your private reply link
            </h2>
            <div className="slug">
              <input
                className="mono"
                readOnly
                aria-label="Your private reply link"
                value={replyLink}
                onFocus={(e) => e.currentTarget.select()}
                style={{
                  flex: 1,
                  minWidth: 0,
                  background: "transparent",
                  border: 0,
                  color: "inherit",
                  font: "inherit",
                }}
              />
              <button
                type="button"
                className="btn btn-primary"
                style={{ minHeight: 36, padding: "0 14px" }}
                onClick={copyLink}
              >
                {copied ? "Copied" : "Copy link"}
              </button>
            </div>
            <p className="muted">
              {POLICY.replies.linkWarning}
              {sentEmail ? ` ${POLICY.replies.linkEmailed}` : ""}
            </p>
          </div>
        ) : null}
        <div
          className="card"
          style={{
            padding: "clamp(22px,4.5cqw,36px)",
            background: "var(--primary)",
            color: "var(--primary-foreground)",
            borderColor: "transparent",
            display: "flex",
            flexDirection: "column",
            gap: 14,
          }}
        >
          <div
            style={{
              fontSize: 13,
              fontWeight: 700,
              letterSpacing: ".08em",
              textTransform: "uppercase",
              opacity: 0.9,
            }}
          >
            Your turn
          </div>
          <h2 className="disp" style={{ fontSize: "clamp(24px,4.2cqw,32px)" }}>
            Curious what people would tell you?
          </h2>
          <p style={{ fontSize: 17, opacity: 0.95 }}>
            Make your own question in a minute. It is free, open source, and
            private by design: not even we can read your answers.
          </p>
          <div className="row" style={{ gap: 14, flexWrap: "wrap" }}>
            <Link className="btn btn-accent btn-lg" href="/sign-up">
              Ask your own question
            </Link>
            <Link
              className="btn btn-lg"
              href="/"
              style={{
                color: "var(--primary-foreground)",
                textDecoration: "underline",
                textUnderlineOffset: 4,
              }}
            >
              What is Honne?
            </Link>
          </div>
        </div>
        <p className="hint" style={{ textAlign: "center" }}>
          <button
            type="button"
            className="theme-switch"
            onClick={() => {
              setReplyLink(null)
              setAllowReplies(false)
              setPhase("form")
            }}
          >
            Send another answer
          </button>
        </p>
      </div>
    )
  }

  const busy = phase === "sending"
  return (
    <form
      className="card"
      style={{ display: "flex", flexDirection: "column", gap: 18 }}
      onSubmit={submit}
      noValidate
    >
      <div className="field">
        <label className="label" htmlFor="a">
          Your answer
        </label>
        <textarea
          id="a"
          className="input textarea"
          placeholder="Say it the way you would say it to a friend."
          style={{ minHeight: busy ? 150 : 170 }}
          value={text}
          maxLength={CAPS.answerText}
          onChange={(e) => setText(e.target.value)}
          disabled={busy}
        />
      </div>
      <div className="cols" style={{ gap: 16 }}>
        <div className="field">
          <label className="label" htmlFor="nm">
            Your name{" "}
            {target.requireName ? null : (
              <span className="opt">(optional)</span>
            )}
          </label>
          <input
            id="nm"
            className="input"
            placeholder={
              target.requireName ? "Your name" : "Leave blank to stay anonymous"
            }
            value={name}
            maxLength={CAPS.name}
            onChange={(e) => setName(e.target.value)}
            disabled={busy}
            autoComplete="name"
          />
        </div>
        <div className="field">
          <label className="label" htmlFor="ml">
            Your email <span className="opt">(optional)</span>
          </label>
          <input
            id="ml"
            className="input"
            type="email"
            placeholder={`So ${target.askerName || "they"} can reply`}
            value={email}
            maxLength={CAPS.email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={busy}
            autoComplete="email"
          />
        </div>
      </div>
      <label className="row check">
        <input
          type="checkbox"
          checked={allowReplies}
          onChange={(e) => setAllowReplies(e.target.checked)}
          disabled={busy}
        />
        <span>Allow {who} to reply</span>
      </label>
      {allowReplies ? <p className="hint">{POLICY.replies.linkHint}</p> : null}
      {email.trim() ? (
        <Note tone="warn">
          <b>{POLICY.replies.notAnonymousLead}</b>{" "}
          {POLICY.replies.notAnonymousRest.replaceAll("{asker}", who)}
          {allowReplies ? ` ${POLICY.replies.emailedNotEncrypted}` : ""}
        </Note>
      ) : null}
      {anonymous && !target.requireName ? (
        <Note tone="tint" icon={<PersonIcon size={20} />}>
          <b>This feedback is anonymous.</b>{" "}
          {POLICY.answerPage.anonymity
            .replace("This feedback is anonymous. ", "")
            .replaceAll("{asker}", who)}
        </Note>
      ) : null}
      {error ? (
        <div className="form-error" role="alert">
          {error}
        </div>
      ) : null}
      <button
        className="btn btn-primary btn-lg btn-block"
        type="submit"
        disabled={busy}
      >
        {busy ? (
          <>
            <svg
              className="spin"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="3"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M12 3a9 9 0 109 9" />
              <circle cx="12" cy="12" r="9" opacity=".25" />
            </svg>
            Sending…
          </>
        ) : (
          "Send my answer"
        )}
      </button>
      <p className="hint" style={{ textAlign: "center" }}>
        {POLICY.answerPage.storedNote}{" "}
        <Link href="/privacy">Privacy notes</Link>
      </p>
    </form>
  )
}
