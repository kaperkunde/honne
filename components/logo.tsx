import Link from "next/link"

/** The 本 seal (hanko) and the wordmark. */
export function Logo({
  href = "/",
  label = "Honne home",
}: {
  href?: string
  label?: string
}) {
  return (
    <Link className="logo" href={href} aria-label={label}>
      <span className="seal" lang="ja">
        本
      </span>
      <span className="wm">honne</span>
    </Link>
  )
}
