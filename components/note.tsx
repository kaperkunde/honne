import type { ReactNode } from "react"

import { InfoIcon, WarnIcon } from "./icons"

/** The quiet box the design uses for "what this means" copy. */
export function Note({
  tone = "default",
  icon,
  children,
}: {
  tone?: "default" | "tint" | "warn"
  icon?: ReactNode
  children: ReactNode
}) {
  const cls =
    tone === "warn"
      ? "note note-warn"
      : tone === "tint"
        ? "note note-tint"
        : "note"
  return (
    <div className={cls} role={tone === "warn" ? "note" : undefined}>
      {icon ??
        (tone === "warn" ? <WarnIcon size={20} /> : <InfoIcon size={20} />)}
      <div>{children}</div>
    </div>
  )
}
