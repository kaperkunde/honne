import Link from "next/link"

import { PlusIcon } from "./icons"
import { Logo } from "./logo"

/** The signed-in header: logo, "New question", and the account avatar. */
export function AppHeader({ name, email }: { name: string; email: string }) {
  const initial = (name.trim() || email).charAt(0).toUpperCase()
  return (
    <header className="nav">
      <Logo href="/dashboard" label="Honne dashboard" />
      <div className="nav-links">
        <Link className="btn btn-primary" href="/questions/new">
          <PlusIcon size={16} />
          New question
        </Link>
        <Link
          className="avatar"
          href="/account"
          aria-label="Account"
          style={{ textDecoration: "none" }}
        >
          {initial}
        </Link>
      </div>
    </header>
  )
}
