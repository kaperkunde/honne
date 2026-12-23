/**
 * The only way a page address reaches the statistics: every dynamic segment is
 * collapsed to a template, and an address that is not one of Honne's pages is
 * not recorded at all (so a mistyped link or a probe never lands in the data).
 * Pure, so the browser and the server share it. Query strings and fragments
 * are cut off first.
 */
const STATIC_PAGES = new Set([
  "/",
  "/account",
  "/dashboard",
  "/notice-and-action",
  "/privacy",
  "/privacy/kaperkunde",
  "/questions/new",
  "/r",
  "/reset",
  "/sign-in",
  "/sign-up",
  "/subprocessors",
  "/taking-feedback",
  "/terms",
])

const DYNAMIC_PAGES: ReadonlyArray<readonly [RegExp, string]> = [
  [/^\/a\/[^/]+$/, "/a/[answerId]"],
  [/^\/q\/[^/]+$/, "/q/[slug]"],
  [/^\/questions\/[^/]+\/edit$/, "/questions/[id]/edit"],
  [/^\/reset\/[^/]+$/, "/reset/[token]"],
]

/** The page's template (`/q/[slug]`), or null when it is not one to record. */
export function templatePath(input: string | null | undefined): string | null {
  if (typeof input !== "string") return null
  let path = input.trim()
  const cut = path.search(/[?#]/)
  if (cut >= 0) path = path.slice(0, cut)
  if (!path.startsWith("/") || path.length > 512) return null
  path = path.replace(/\/{2,}/g, "/")
  if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1)
  if (STATIC_PAGES.has(path)) return path
  for (const [pattern, template] of DYNAMIC_PAGES)
    if (pattern.test(path)) return template
  return null
}

/** Pages that answerers see: recorded without a visitor number. */
export function isAnswererPath(template: string): boolean {
  return template === "/q/[slug]" || template === "/r"
}
