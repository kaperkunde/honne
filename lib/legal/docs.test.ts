import {
  getLegalDocsProblem,
  readLegalManifest,
} from "@kaperkunde/legal/server"
import { findBrokenLegalLinks } from "@kaperkunde/legal/testing"
import { describe, expect, it } from "vitest"

import { legalDocsOptions, legalSite } from "@/lib/legal/docs"

/**
 * Runs against whatever documents the app would serve: HONNE_LEGAL_DOCS_DIR
 * when set (a kaperkunde/legal checkout with a manifest.json, which
 * `node scripts/manifest.mjs` writes), otherwise @kaperkunde/legal-docs.
 */
describe("legal documents", () => {
  it("are all on disk and match their manifest", async () => {
    const options = legalDocsOptions()
    expect(
      await getLegalDocsProblem({ docs: legalSite.docs, ...options }),
    ).toBeNull()
  })

  it("have no broken links", () => {
    const options = legalDocsOptions()
    const { commit } = readLegalManifest(options)
    expect(
      findBrokenLegalLinks({ site: legalSite, commit, ...options }),
    ).toEqual([])
  })
})
