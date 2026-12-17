"use client"

import { track } from "@kaperkunde/stats/client"

/** A "Report" mailto link that counts the click (no page, id or reason). */
export function ReportLink({
  href,
  children,
}: {
  href: string
  children: React.ReactNode
}) {
  return (
    <a href={href} onClick={() => track("report_clicked")}>
      {children}
    </a>
  )
}
