import Link from "next/link"
import type { ReactNode } from "react"

import { LockIcon } from "./icons"
import { Logo } from "./logo"
import { PageFrame } from "./page-frame"
import { SiteFooter } from "./site-footer"

type Copy = { eyebrow: string; title: string; text: string }

/** The two-column auth layout from the design: copy on the left, the card on the right. */
export function AuthShell({
  copy,
  tabs,
  children,
}: {
  copy: Copy
  tabs?: "sign-up" | "sign-in"
  children: ReactNode
}) {
  return (
    <PageFrame>
      <header className="nav">
        <Logo />
        <Link className="tab" href="/">
          Back to start
        </Link>
      </header>
      <main
        className="cols"
        style={{ padding: "40px 0 0", gap: 56, alignItems: "flex-start" }}
      >
        <div style={{ flex: "1 1 360px", paddingTop: 12 }}>
          <div className="eyebrow">{copy.eyebrow}</div>
          <h1
            className="disp"
            style={{ fontSize: "clamp(32px,5cqw,46px)", marginTop: 12 }}
          >
            {copy.title}
          </h1>
          <p
            className="muted"
            style={{ fontSize: 18, marginTop: 16, maxWidth: 440 }}
          >
            {copy.text}
          </p>
          <div
            className="row hide-s"
            style={{
              marginTop: 32,
              gap: 12,
              color: "var(--muted-foreground)",
              fontSize: 14,
            }}
          >
            <LockIcon size={20} />
            <span>
              Your answers are encrypted. We cannot read the ones we store.
            </span>
          </div>
        </div>
        <div style={{ flex: "1 1 420px", maxWidth: 520 }}>
          <div
            className="card"
            style={{
              padding: 28,
              display: "flex",
              flexDirection: "column",
              gap: 18,
            }}
          >
            {tabs ? (
              <div className="row" style={{ gap: 4 }}>
                <Link
                  className={tabs === "sign-up" ? "tab on" : "tab"}
                  href="/sign-up"
                  aria-current={tabs === "sign-up" ? "page" : undefined}
                >
                  Sign up
                </Link>
                <Link
                  className={tabs === "sign-in" ? "tab on" : "tab"}
                  href="/sign-in"
                  aria-current={tabs === "sign-in" ? "page" : undefined}
                >
                  Sign in
                </Link>
              </div>
            ) : null}
            {children}
          </div>
          <p className="hint" style={{ marginTop: 14, padding: "0 6px" }}>
            By continuing you agree to the{" "}
            <Link href="/terms" className="link">
              terms
            </Link>{" "}
            and the{" "}
            <Link href="/privacy" className="link">
              privacy notes
            </Link>
            . We keep one session cookie and nothing else.
          </p>
        </div>
      </main>
      <SiteFooter />
    </PageFrame>
  )
}
