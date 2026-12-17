import Link from "next/link"
import { splitTitle } from "@kaperkunde/legal"
import { LegalMarkdown } from "@kaperkunde/legal/react"
import { readLegalDoc, readLegalManifest } from "@kaperkunde/legal/server"
import type { Metadata } from "next"

import { legalDocsOptions, legalSite } from "@/lib/legal/docs"

import { Logo } from "./logo"
import { PageFrame } from "./page-frame"
import { SiteFooter } from "./site-footer"

export function legalMetadata(path: string): Metadata {
  const doc = legalSite.doc(path)
  return { title: doc.title, description: doc.description }
}

function commit(): string {
  try {
    return readLegalManifest(legalDocsOptions()).commit
  } catch {
    return "main"
  }
}

/** One legal document at its route, read from legal-docs (or HONNE_LEGAL_DOCS_DIR). */
export async function LegalPage({ path }: { path: string }) {
  const doc = legalSite.doc(path)
  const { body } = splitTitle(await readLegalDoc(doc, legalDocsOptions()))
  return (
    <PageFrame narrow>
      <header className="nav">
        <Logo />
        <Link className="tab" href="/">
          Back to start
        </Link>
      </header>
      <main>
        <nav className="legal-tabs" aria-label="Legal documents">
          {legalSite.docs.map((d) => (
            <Link
              key={d.path}
              href={d.path}
              className={d.path === path ? "tab on" : "tab"}
              aria-current={d.path === path ? "page" : undefined}
            >
              {d.label}
            </Link>
          ))}
        </nav>
        <h1
          className="disp"
          style={{ fontSize: "clamp(30px,5cqw,40px)", margin: "16px 0 8px" }}
        >
          {doc.title}
        </h1>
        <div className="legal">
          <LegalMarkdown
            markdown={body}
            sourcePath={doc.sourcePath}
            commit={commit()}
            site={legalSite}
          />
        </div>
      </main>
      <SiteFooter />
    </PageFrame>
  )
}
