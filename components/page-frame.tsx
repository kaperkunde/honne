import type { ReactNode } from "react"

/** The page wrapper every route uses: the container for cq units, then the centred column. */
export function PageFrame({
  children,
  narrow = false,
}: {
  children: ReactNode
  narrow?: boolean
}) {
  return (
    <div className="hn-page">
      <div className={narrow ? "wrap-s" : "wrap"}>{children}</div>
    </div>
  )
}
