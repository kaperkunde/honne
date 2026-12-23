import Link from "next/link"
import type { ReactNode } from "react"

import { ReportProblem } from "./report-problem"
import { ThemeSwitch } from "./theme-switch"

/** Footer from the design: links, theme switch, and the one-line operator note. */
export function SiteFooter({ extra }: { extra?: ReactNode }) {
  return (
    <footer className="foot">
      <div className="foot-links">
        <Link href="/privacy">Privacy</Link>
        <Link href="/terms">Terms</Link>
        <a href="https://github.com/kaperkunde/honne">Source on GitHub (MIT)</a>
        <Link href="/notice-and-action">Report abuse</Link>
        <ReportProblem />
        {extra}
        <ThemeSwitch />
      </div>
      <div>
        Honne is free, run by Kaperkunde at honne.kaperkun.de. Self-host it if
        you like.
      </div>
    </footer>
  )
}
