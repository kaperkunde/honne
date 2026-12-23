"use client"

import { ReportForm } from "@kaperkunde/kaido/react"
import { usePathname } from "next/navigation"
import {
  createContext,
  useContext,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react"

import { POLICY } from "@/lib/policy-copy"
import { templatePath } from "@/lib/stats/paths"

const Enabled = createContext(false)

/** Set once by the layout, so pages that run in the browser know it too. */
export function ReportProblemProvider({
  enabled,
  children,
}: {
  enabled: boolean
  children: ReactNode
}) {
  return <Enabled value={enabled}>{children}</Enabled>
}

/**
 * "Report a problem" and the form it opens. A dialog and not a page, so an
 * answer somebody is still writing stays where it is. Shows nothing while the
 * operator has no Kaido. Reports of abuse are something else: components/report-link.
 */
export function ReportProblem({
  className = "text-button",
}: {
  className?: string
}) {
  const enabled = useContext(Enabled)
  const page = templatePath(usePathname()) ?? ""
  const titleId = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const sent = useRef(false)
  // 0 until first opened; a new number starts an empty form.
  const [form, setForm] = useState(0)
  if (!enabled) return null
  const copy = POLICY.problemReport

  function open() {
    if (form === 0 || sent.current) setForm(form + 1)
    sent.current = false
    dialog.current?.showModal()
    title.current?.focus()
  }

  return (
    <>
      <button type="button" className={className} onClick={open}>
        {copy.link}
      </button>
      <dialog ref={dialog} className="problem-dialog" aria-labelledby={titleId}>
        <h2 id={titleId} ref={title} tabIndex={-1} className="disp">
          {copy.title}
        </h2>
        <p>
          <strong>{copy.notEncrypted}</strong> {copy.leaveOut}
        </p>
        <p>{copy.signedIn}</p>
        {form > 0 ? (
          <ReportForm
            key={form}
            action="/api/report"
            page={page}
            className="problem-form"
            labels={{ text: copy.text, email: copy.email }}
            onSent={() => {
              sent.current = true
            }}
          />
        ) : null}
        <p className="problem-loading">{copy.loading}</p>
        <p className="hint">
          {copy.abuse}{" "}
          <a href="/notice-and-action" target="_blank" className="link">
            {copy.abuseLink}
          </a>
        </p>
        <button
          type="button"
          className="btn btn-outline"
          onClick={() => dialog.current?.close()}
        >
          Close
        </button>
      </dialog>
    </>
  )
}
