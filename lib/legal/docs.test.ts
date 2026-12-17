import {
  getLegalDocsProblem,
  readLegalManifest,
} from "@kaperkunde/legal/server"
import { findBrokenLegalLinks } from "@kaperkunde/legal/testing"
import { describe, expect, it } from "vitest"

import { legalDocsOptions, legalSite } from "@/lib/legal/docs"

/**
 * Runs against whatever documents the app would serve: HONNE_LEGAL_DOCS_DIR
 * when set (point it at a kaperkunde/legal checkout that has a manifest.json,
 * `node scripts/manifest.mjs` writes one), otherwise the fixtures.
 */
const real = Boolean(process.env.HONNE_LEGAL_DOCS_DIR?.trim()) // fixtures carry no manifest

describe("legal documents", () => {
  it.skipIf(!real)("are all on disk and match their manifest", async () => {
    const options = legalDocsOptions()
    expect(
      await getLegalDocsProblem({ docs: legalSite.docs, ...options }),
    ).toBeNull()
  })

  it.skipIf(!real)("have no broken links", () => {
    const options = legalDocsOptions()
    const { commit } = readLegalManifest(options)
    expect(
      findBrokenLegalLinks({ site: legalSite, commit, ...options }),
    ).toEqual([])
  })
})
