"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useRef, useState, type FormEvent } from "react"

import { authClient } from "@/lib/client/auth-client"
import {
  FlowError,
  passwordProblem,
  resetPassword,
  signIn,
  signUp,
} from "@/lib/client/flows"

import { InfoIcon, KeyIcon, WarnIcon } from "./icons"
import { Note } from "./note"

function message(error: unknown): string {
  if (error instanceof FlowError) {
    switch (error.code) {
      case "weak_password":
        return error.message
      case "email_taken":
        return "There is already an account for that email. Try signing in."
      case "invalid_credentials":
        return "That email and password do not match."
      case "rate_limited":
        return "Too many tries. Wait a little and try again."
      case "invalid_token":
        return "This link has expired or was already used. Ask for a new one."
      case "stale_epoch":
        return "Something changed while you were typing. Reload and try again."
      default:
        return "Something went wrong. Try again."
    }
  }
  return "Something went wrong. Check your connection and try again."
}

function FormError({ error }: { error: string | null }) {
  return error ? (
    <div className="form-error" role="alert">
      {error}
    </div>
  ) : null
}

function safeNext(value: string | null): string {
  return value && /^\/(?![/\\])[\w\-./?=&%]*$/.test(value)
    ? value
    : "/dashboard"
}

export function SignUpForm() {
  const router = useRouter()
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [name, setName] = useState("")
  const [age, setAge] = useState(false)
  const [ack, setAck] = useState(false)
  const passkeyLater = useRef(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    const wantsPasskey = passkeyLater.current
    passkeyLater.current = false
    const problem = passwordProblem(password)
    if (problem) return setError(problem)
    if (!age) return setError("Please confirm that you are 16 or older.")
    if (!ack)
      return setError("Please tick the box about forgetting your password.")
    setBusy(true)
    try {
      await signUp({ email, password, name, ageConfirmed: age, forgetAck: ack })
      if (wantsPasskey)
        await authClient.passkey
          .addPasskey({ name: "This device" })
          .catch(() => null)
      router.push("/dashboard")
      router.refresh()
    } catch (err) {
      setError(message(err))
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} style={{ display: "contents" }} noValidate>
      <div className="field">
        <label className="label" htmlFor="email">
          Email
        </label>
        <input
          id="email"
          className="input"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
      </div>
      <div className="field">
        <label className="label" htmlFor="name">
          Display name <span className="opt">(optional)</span>
        </label>
        <input
          id="name"
          className="input"
          autoComplete="name"
          maxLength={80}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <span className="hint">
          Shown on your question page as &ldquo;{name.trim() || "Someone"}{" "}
          asks&rdquo;.
        </span>
      </div>
      <div className="field">
        <label className="label" htmlFor="password">
          Password
        </label>
        <input
          id="password"
          className="input"
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
        <span className="hint">
          At least 12 characters. A few random words work well.
        </span>
      </div>

      <Note tone="tint" icon={<InfoIcon size={20} />}>
        <b>If you forget your password, old answers cannot be read.</b>
        <br />
        Your answers are locked with a key made from your password, right here
        in your browser. We never have it, so we cannot unlock anything for you.
        Every answer is also emailed to you, so your inbox is your backup.
      </Note>
      <label className="row check">
        <input
          type="checkbox"
          checked={ack}
          onChange={(e) => setAck(e.target.checked)}
        />
        <span>
          I understand that a forgotten password means old answers cannot be
          read.
        </span>
      </label>
      <label className="row check">
        <input
          type="checkbox"
          checked={age}
          onChange={(e) => setAge(e.target.checked)}
        />
        <span>I&apos;m 16 or older.</span>
      </label>

      <FormError error={error} />
      <button
        className="btn btn-primary btn-lg btn-block"
        type="submit"
        disabled={busy}
      >
        {busy ? "Creating your account…" : "Create my account"}
      </button>
      <div className="divider">or</div>
      <button
        className="btn btn-outline btn-block"
        type="submit"
        disabled={busy}
        onClick={() => {
          passkeyLater.current = true
        }}
      >
        <KeyIcon size={18} />
        Add a passkey after sign up
      </button>
      <p className="hint" style={{ textAlign: "center" }}>
        Passkeys are optional. A password always works.
      </p>
    </form>
  )
}

export function SignInForm({ next }: { next: string | null }) {
  const router = useRouter()
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      await signIn({ email, password })
      router.push(safeNext(next))
      router.refresh()
    } catch (err) {
      setError(message(err))
      setBusy(false)
    }
  }

  async function withPasskey() {
    setError(null)
    setBusy(true)
    const res = await authClient.signIn.passkey().catch(() => null)
    if (!res || res.error) {
      setError("That passkey did not work. Use your password instead.")
      setBusy(false)
      return
    }
    router.push(safeNext(next))
    router.refresh()
  }

  return (
    <form onSubmit={submit} style={{ display: "contents" }} noValidate>
      <div className="field">
        <label className="label" htmlFor="email">
          Email
        </label>
        <input
          id="email"
          className="input"
          type="email"
          autoComplete="email webauthn"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
      </div>
      <div className="field">
        <label className="label" htmlFor="password">
          Password
        </label>
        <input
          id="password"
          className="input"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
        <Link
          href="/reset"
          style={{
            fontSize: 14,
            fontWeight: 600,
            alignSelf: "flex-start",
            minHeight: 32,
            display: "inline-flex",
            alignItems: "center",
          }}
        >
          Forgot your password?
        </Link>
      </div>
      <FormError error={error} />
      <button
        className="btn btn-primary btn-lg btn-block"
        type="submit"
        disabled={busy}
      >
        {busy ? "Signing in…" : "Sign in"}
      </button>
      <div className="divider">or</div>
      <button
        className="btn btn-outline btn-block"
        type="button"
        disabled={busy}
        onClick={withPasskey}
      >
        <KeyIcon size={18} />
        Sign in with a passkey
      </button>
      <p className="hint" style={{ textAlign: "center" }}>
        A passkey signs you in. You still enter your password once on each
        device to read answers.
      </p>
    </form>
  )
}

/** Step 1 of a reset: ask for the email. The answer never says whether an account exists. */
export function ResetRequestForm() {
  const [email, setEmail] = useState("")
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const res = await authClient
      .requestPasswordReset({ email })
      .catch(() => null)
    setBusy(false)
    if (!res || res.error) {
      setError(
        res?.error?.status === 429
          ? "Too many tries. Wait a little and try again."
          : "Something went wrong. Try again.",
      )
      return
    }
    setSent(true)
  }

  if (sent) {
    return (
      <Note tone="tint" icon={<InfoIcon size={20} />}>
        <b>Check your email.</b>
        <br />
        If there is an account for that address, we sent a link that works for
        one hour.
      </Note>
    )
  }
  return (
    <form onSubmit={submit} style={{ display: "contents" }} noValidate>
      <div className="field">
        <label className="label" htmlFor="email">
          Email
        </label>
        <input
          id="email"
          className="input"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
      </div>
      <FormError error={error} />
      <button
        className="btn btn-primary btn-lg btn-block"
        type="submit"
        disabled={busy || !email}
      >
        {busy ? "Sending…" : "Email me a reset link"}
      </button>
    </form>
  )
}

/** Step 2 of a reset: the warning, the tick, a new password. */
export function ResetForm({ token }: { token: string }) {
  const router = useRouter()
  const [password, setPassword] = useState("")
  const [ack, setAck] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    const problem = passwordProblem(password)
    if (problem) return setError(problem)
    if (!ack) return setError("Please tick the box to continue.")
    setBusy(true)
    try {
      await resetPassword({ token, password, forgetAck: ack })
      router.push("/sign-in?reset=1")
    } catch (err) {
      setError(message(err))
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} style={{ display: "contents" }} noValidate>
      <div className="field">
        <label className="label" htmlFor="password">
          New password
        </label>
        <input
          id="password"
          className="input"
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
        <span className="hint">
          At least 12 characters. A few random words work well.
        </span>
      </div>
      <Note tone="warn" icon={<WarnIcon size={20} />}>
        <b>A new password means a fresh start.</b>
        <br />
        Answers are locked with a key made from your old password, so Honne
        cannot read your existing answers after the reset. They stay safe in
        your inbox, where we emailed each one. New answers will work normally.
      </Note>
      <label className="row check">
        <input
          type="checkbox"
          checked={ack}
          onChange={(e) => setAck(e.target.checked)}
        />
        <span>
          I understand that old answers can no longer be read in Honne.
        </span>
      </label>
      <FormError error={error} />
      <button
        className="btn btn-primary btn-lg btn-block"
        type="submit"
        disabled={busy}
      >
        {busy ? "Setting your password…" : "Set new password and start fresh"}
      </button>
    </form>
  )
}
