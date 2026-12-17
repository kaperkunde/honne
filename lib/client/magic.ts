/**
 * The magic link is `/a/<answerId>#t=<token>`. The token is in the fragment, so
 * the browser never puts it in a request URL, an access log or a Referer; this
 * code reads it and sends it in a POST body.
 */
export function tokenFromHash(hash: string): string | null {
  const m = /^#(?:.*&)?t=([A-Za-z0-9_-]{43})(?:&.*)?$/.exec(hash)
  return m ? m[1] : null
}

export type MagicResult = { answerId: string; limited: boolean }

export async function redeemMagicLink(
  hash: string,
  fetchImpl: typeof fetch = fetch,
): Promise<MagicResult | null> {
  const token = tokenFromHash(hash)
  if (!token) return null
  const res = await fetchImpl("/api/magic", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token }),
  })
  if (!res.ok) return null
  return (await res.json()) as MagicResult
}
