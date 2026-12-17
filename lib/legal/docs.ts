import { defineLegalSite, type LegalDoc } from "@kaperkunde/legal"
import type { LegalDocsOptions } from "@kaperkunde/legal/server"

const docs: LegalDoc[] = [
  {
    path: "/privacy",
    sourcePath: "honne/privacy.md",
    label: "Privacy",
    title: "Honne Privacy Notice",
    description:
      "What Honne keeps, what is encrypted, and what we can and cannot see.",
  },
  {
    path: "/terms",
    sourcePath: "honne/terms.md",
    label: "Terms",
    title: "Honne Terms of Use",
    description: "The rules for asking questions and answering them on Honne.",
  },
  {
    path: "/subprocessors",
    sourcePath: "honne/subprocessors.md",
    label: "Subprocessors",
    title: "Honne Subprocessors",
    description: "The services that help run Honne.",
  },
  {
    path: "/privacy/kaperkunde",
    sourcePath: "privacy.md",
    label: "Kaperkunde policy",
    title: "Kaperkunde Privacy Policy",
    description: "The company-wide privacy policy behind Honne.",
  },
  {
    path: "/notice-and-action",
    sourcePath: "notice-and-action.md",
    label: "Report abuse",
    title: "Notice and Action",
    description: "How to report content on Honne.",
  },
]

export const legalSite = defineLegalSite({ docs })

/**
 * Where the documents are read from.
 *
 * HONNE_LEGAL_DOCS_DIR points at a folder laid out like the legal repository:
 * self-hosters use it for their own documents.
 * TODO: until @kaperkunde/legal-docs publishes honne/, the default is the
 * placeholder fixtures in ./legal-fixtures. Drop the default (so the package
 * is read) once it does.
 */
export function legalDocsOptions(): LegalDocsOptions {
  return {
    docsRoot: process.env.HONNE_LEGAL_DOCS_DIR?.trim() || "legal-fixtures",
  }
}
