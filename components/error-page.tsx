import Link from "next/link"
import type { ReactNode } from "react"

import { Logo } from "./logo"
import { PageFrame } from "./page-frame"
import { ReportProblem } from "./report-problem"

/** What somebody sees when a page is not there or could not be shown. */
export function ErrorPage({
  title,
  text,
  action,
}: {
  title: string
  text: string
  action?: ReactNode
}) {
  return (
    <PageFrame narrow>
      <header className="nav">
        <Logo />
        <Link className="tab" href="/">
          Back to start
        </Link>
      </header>
      <main className="card" style={{ marginBlock: 20 }}>
        <h1 className="disp" style={{ fontSize: 28 }}>
          {title}
        </h1>
        <p className="muted" style={{ marginTop: 8 }}>
          {text}
        </p>
        <div className="row" style={{ marginTop: 20, flexWrap: "wrap" }}>
          {action}
          <ReportProblem className="btn btn-outline" />
        </div>
      </main>
    </PageFrame>
  )
}
