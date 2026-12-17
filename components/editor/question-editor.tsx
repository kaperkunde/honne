"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useRef, useState, type FormEvent } from "react"

import { UploadIcon } from "@/components/icons"
import { Note } from "@/components/note"
import { OgPreview, type PreviewTone } from "@/components/og-preview"
import { CAPS } from "@/lib/limits"
import { POLICY } from "@/lib/policy-copy"
import { stripStars } from "@/lib/questions/og-text"

export type EditorQuestion = {
  id: string
  slug: string
  text: string
  note: string | null
  status: "LIVE" | "PAUSED"
  requireName: boolean
  ogTone: PreviewTone
  imageMode: "GENERATED" | "UPLOADED"
  imageVersion: number
}

const TONES: { id: PreviewTone; label: string; color: string }[] = [
  { id: "INDIGO", label: "Indigo", color: "#28496F" },
  { id: "VERMILION", label: "Vermilion", color: "#C93A27" },
  { id: "SUN", label: "Sun", color: "#F2C14E" },
  { id: "PAPER", label: "Paper", color: "#F7F4EE" },
]

async function call(
  url: string,
  method: string,
  body?: unknown,
): Promise<{ ok: boolean; status: number; data: Record<string, unknown> }> {
  const res = await fetch(url, {
    method,
    credentials: "same-origin",
    headers:
      body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>
  return { ok: res.ok, status: res.status, data }
}

/** Create or edit one question, with the live share-image preview. */
export function QuestionEditor({
  question,
  host,
  askerName,
}: {
  question: EditorQuestion | null
  host: string
  askerName: string
}) {
  const router = useRouter()
  const [q, setQ] = useState(question)
  const [text, setText] = useState(question?.text ?? "")
  const [note, setNote] = useState(question?.note ?? "")
  const [requireName, setRequireName] = useState(question?.requireName ?? false)
  const [tone, setTone] = useState<PreviewTone>(question?.ogTone ?? "INDIGO")
  const [mode, setMode] = useState(question?.imageMode ?? "GENERATED")
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [confirm, setConfirm] = useState<"link" | "delete" | null>(null)
  const [version, setVersion] = useState(question?.imageVersion ?? 1)
  const file = useRef<HTMLInputElement>(null)

  const fail = (m: string) => {
    setError(m)
    setBusy(null)
  }

  async function save(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!text.trim()) return fail("Write your question first.")
    setBusy("save")
    const payload = { text, note, requireName, ogTone: tone }
    const res = q
      ? await call(`/api/questions/${q.id}`, "PATCH", {
          ...payload,
          imageMode: mode,
        })
      : await call("/api/questions", "POST", payload)
    if (!res.ok) {
      return fail(
        res.status === 403
          ? "Unlock with your password first."
          : "Could not save. Check the text and try again.",
      )
    }
    router.push("/dashboard")
    router.refresh()
  }

  async function upload(f: File) {
    if (!q) return
    setError(null)
    if (f.size > 2 * 1024 * 1024) return fail("That file is over 2 MB.")
    setBusy("upload")
    const res = await fetch(`/api/questions/${q.id}/image`, {
      method: "PUT",
      credentials: "same-origin",
      body: f,
    })
    if (!res.ok) return fail("Use a PNG or JPG under 2 MB.")
    const data = (await res.json()) as { imageVersion: number }
    setVersion(data.imageVersion)
    setMode("UPLOADED")
    setBusy(null)
  }

  async function newLink() {
    if (!q) return
    setBusy("link")
    const res = await call(`/api/questions/${q.id}/regenerate`, "POST")
    if (!res.ok) return fail("Could not make a new link.")
    setQ({ ...q, slug: String(res.data.slug) })
    setConfirm(null)
    setBusy(null)
  }

  async function toggleStatus() {
    if (!q) return
    const next = q.status === "LIVE" ? "PAUSED" : "LIVE"
    setBusy("status")
    const res = await call(`/api/questions/${q.id}/status`, "POST", {
      status: next,
    })
    if (!res.ok) return fail("Could not change that.")
    setQ({ ...q, status: next })
    setBusy(null)
  }

  async function remove() {
    if (!q) return
    setBusy("delete")
    const res = await call(`/api/questions/${q.id}`, "DELETE")
    if (!res.ok) return fail("Could not delete the question.")
    router.push("/dashboard")
    router.refresh()
  }

  async function copy() {
    if (!q) return
    try {
      await navigator.clipboard.writeText(`https://${host}/q/${q.slug}`)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      /* the link is selectable text too */
    }
  }

  const title = q ? "Edit question" : "New question"
  const uploaded = mode === "UPLOADED" && q

  return (
    <form onSubmit={save}>
      <div style={{ paddingTop: 8 }}>
        <Link
          href="/dashboard"
          style={{
            fontSize: 14,
            fontWeight: 600,
            display: "inline-flex",
            alignItems: "center",
            minHeight: 36,
          }}
        >
          ← Back to your questions
        </Link>
        <h1 className="disp" style={{ fontSize: 34, marginTop: 4 }}>
          {title}
        </h1>
      </div>

      <div
        className="cols"
        style={{ gap: 32, alignItems: "flex-start", marginTop: 24 }}
      >
        <div
          style={{
            flex: "1 1 460px",
            display: "flex",
            flexDirection: "column",
            gap: 22,
          }}
        >
          <div className="field">
            <label className="label" htmlFor="q">
              Your question
            </label>
            <textarea
              id="q"
              className="input textarea"
              style={{ minHeight: 96, fontSize: 18, fontWeight: 600 }}
              value={text}
              maxLength={CAPS.question}
              onChange={(e) => setText(e.target.value)}
              required
            />
            <span className="hint">
              Short questions get the kindest, clearest answers. Put *stars*
              around a word to highlight it in the share image.
            </span>
          </div>
          <div className="field">
            <label className="label" htmlFor="n">
              A note above the answer box{" "}
              <span className="opt">(optional)</span>
            </label>
            <textarea
              id="n"
              className="input textarea"
              style={{ minHeight: 140 }}
              value={note}
              maxLength={CAPS.note}
              onChange={(e) => setNote(e.target.value)}
            />
            <span className="hint">
              Say why you are asking, and that anonymous is welcome. It sets the
              tone.
            </span>
          </div>

          <div className="field">
            <span className="label">Share link</span>
            {q ? (
              <>
                <div className="slug">
                  <span className="mono">
                    {host}/q/<b>{q.slug}</b>
                  </span>
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ minHeight: 36, padding: "0 14px" }}
                    onClick={copy}
                  >
                    {copied ? "Copied" : "Copy"}
                  </button>
                </div>
                <span className="hint">
                  A random link, hard to guess. Anyone who has it can answer.{" "}
                  {confirm === "link" ? (
                    <>
                      The old link stops working at once.{" "}
                      <button
                        type="button"
                        className="theme-switch"
                        onClick={newLink}
                        disabled={busy === "link"}
                      >
                        Yes, make a new link
                      </button>{" "}
                      <button
                        type="button"
                        className="theme-switch"
                        onClick={() => setConfirm(null)}
                      >
                        Keep this one
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="theme-switch"
                        onClick={() => setConfirm("link")}
                      >
                        Make a new link
                      </button>{" "}
                      (the old one stops working).
                    </>
                  )}
                </span>
              </>
            ) : (
              <span className="hint">
                Your private link appears here once you save.
              </span>
            )}
          </div>

          <label className="row check">
            <input
              type="checkbox"
              checked={requireName}
              onChange={(e) => setRequireName(e.target.checked)}
            />
            <span>
              <b>Ask for a name.</b> People must type a name before they can
              send. It does not check that the name is real.
            </span>
          </label>

          <div
            className="card"
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 16,
              padding: 22,
            }}
          >
            <div>
              <h2 className="disp" style={{ fontSize: 20 }}>
                Share image
              </h2>
              <p className="muted" style={{ fontSize: 14.5, marginTop: 4 }}>
                Shown when your link is pasted into chat or social posts. We
                make one from your question, big and bold like a text post.
              </p>
            </div>
            <div
              className="row"
              style={{ gap: 8, flexWrap: "wrap" }}
              role="radiogroup"
              aria-label="Image source"
            >
              <button
                type="button"
                role="radio"
                aria-checked={mode === "GENERATED"}
                className={`tab${mode === "GENERATED" ? " on" : ""}`}
                style={{
                  border: 0,
                  cursor: "pointer",
                  background: mode === "GENERATED" ? undefined : "none",
                }}
                onClick={() => setMode("GENERATED")}
              >
                Made for me
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={mode === "UPLOADED"}
                className={`tab${mode === "UPLOADED" ? " on" : ""}`}
                style={{
                  border: 0,
                  cursor: "pointer",
                  background: mode === "UPLOADED" ? undefined : "none",
                }}
                onClick={() =>
                  q
                    ? file.current?.click()
                    : setError("Save the question first, then upload an image.")
                }
              >
                Upload my own
              </button>
            </div>
            <div className="field">
              <span className="label">Colour</span>
              <div
                className="row"
                style={{ gap: 12, flexWrap: "wrap" }}
                role="radiogroup"
                aria-label="Colour"
              >
                {TONES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="radio"
                    aria-checked={tone === t.id}
                    aria-label={t.label}
                    title={t.label}
                    className={`sw${tone === t.id ? " on" : ""}`}
                    style={{ background: t.color, cursor: "pointer" }}
                    onClick={() => setTone(t.id)}
                  />
                ))}
              </div>
              <span className="hint">
                The type shrinks to fit longer questions. Emoji and some scripts
                may show as boxes in the made image; upload your own if that
                happens.
              </span>
            </div>
            <div
              style={{
                border: "2px dashed var(--input)",
                borderRadius: 12,
                padding: 16,
                display: "flex",
                gap: 14,
                alignItems: "center",
                flexWrap: "wrap",
              }}
            >
              <UploadIcon size={26} stroke="var(--primary)" />
              <div style={{ flex: "1 1 200px" }}>
                <b>Or upload your own image</b>
                <div className="hint">
                  PNG or JPG, 1200 × 630 px, under 2 MB. It replaces the made
                  image. We resize it and remove its hidden data.
                </div>
              </div>
              <button
                type="button"
                className="btn btn-outline"
                style={{ minHeight: 40 }}
                disabled={!q || busy === "upload"}
                onClick={() => file.current?.click()}
              >
                {busy === "upload" ? "Uploading…" : "Choose file"}
              </button>
              <input
                ref={file}
                type="file"
                accept="image/png,image/jpeg"
                hidden
                aria-label="Choose image file"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  e.target.value = ""
                  if (f) void upload(f)
                }}
              />
            </div>
            {!q ? (
              <span className="hint">
                Save the question first to upload an image.
              </span>
            ) : null}
          </div>

          <Note tone="warn">
            <b>Your question and its image are public.</b>{" "}
            {POLICY.askerControls.publicWarning.replace(
              "Your question and its image are public. ",
              "",
            )}
          </Note>

          {error ? (
            <div className="form-error" role="alert">
              {error}
            </div>
          ) : null}

          <div className="row" style={{ gap: 12, flexWrap: "wrap" }}>
            <button
              className="btn btn-primary btn-lg"
              type="submit"
              disabled={busy === "save"}
            >
              {busy === "save" ? "Saving…" : "Save question"}
            </button>
            <Link className="btn btn-outline btn-lg" href="/dashboard">
              Cancel
            </Link>
            {q ? (
              <span
                style={{
                  marginLeft: "auto",
                  display: "flex",
                  gap: 8,
                  flexWrap: "wrap",
                }}
              >
                <button
                  type="button"
                  className="btn"
                  onClick={toggleStatus}
                  disabled={busy === "status"}
                >
                  {q.status === "LIVE" ? "Pause link" : "Resume link"}
                </button>
                {confirm === "delete" ? (
                  <button
                    type="button"
                    className="btn"
                    style={{ color: "var(--destructive)" }}
                    onClick={remove}
                    disabled={busy === "delete"}
                  >
                    Yes, delete it and its answers
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn"
                    style={{ color: "var(--destructive)" }}
                    onClick={() => setConfirm("delete")}
                  >
                    Delete question
                  </button>
                )}
              </span>
            ) : null}
          </div>
        </div>

        <div style={{ flex: "1 1 380px", minWidth: 0 }}>
          <div
            className="card"
            style={{
              padding: 20,
              display: "flex",
              flexDirection: "column",
              gap: 14,
            }}
          >
            <div className="row" style={{ justifyContent: "space-between" }}>
              <h2 className="disp" style={{ fontSize: 20 }}>
                Live preview
              </h2>
              <span className="badge badge-ok">Updates as you type</span>
            </div>
            {uploaded ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={`/og/${q.slug}/${version}`}
                alt="Your uploaded share image"
                style={{
                  width: "100%",
                  borderRadius: 6,
                  aspectRatio: "1200 / 630",
                  objectFit: "cover",
                }}
              />
            ) : (
              <OgPreview text={text} tone={tone} host={host} />
            )}
            <div className="hint">
              Preview of the share image, updated as you type.
            </div>
            <div
              style={{
                border: "1px solid var(--border)",
                borderRadius: 12,
                overflow: "hidden",
                background: "var(--background)",
              }}
            >
              {uploaded ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={`/og/${q.slug}/${version}`}
                  alt=""
                  style={{
                    width: "100%",
                    aspectRatio: "1200 / 630",
                    objectFit: "cover",
                    display: "block",
                  }}
                />
              ) : (
                <OgPreview text={text} tone={tone} host={host} small />
              )}
              <div style={{ padding: "10px 14px" }}>
                <div
                  className="muted"
                  style={{
                    fontSize: 12,
                    textTransform: "uppercase",
                    letterSpacing: ".04em",
                  }}
                >
                  {host}
                </div>
                <div style={{ fontWeight: 700, fontSize: 15 }}>
                  {stripStars(text) || "Your question"}
                </div>
                <div className="muted" style={{ fontSize: 13.5 }}>
                  {askerName || "Someone"} would like your honest answer.
                  Anonymous is welcome.
                </div>
              </div>
            </div>
            <div className="hint">Same card in a link preview.</div>
          </div>
        </div>
      </div>
    </form>
  )
}
