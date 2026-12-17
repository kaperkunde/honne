/** Small helpers for route handlers. Request bodies are never logged. */
export const NO_STORE = { "Cache-Control": "no-store" } as const

export function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: NO_STORE })
}

export function badRequest(code = "bad_request"): Response {
  return json({ error: code }, 400)
}

/**
 * The body as text, or null when it is bigger than `maxBytes` bytes. The size
 * is checked before anything is buffered: a declared Content-Length over the
 * cap is refused outright, and the stream is read chunk by chunk with a running
 * count and cancelled the moment it passes the cap, so a huge upload never sits
 * in memory.
 */
export async function readBodyText(
  request: Request,
  maxBytes: number,
): Promise<string | null> {
  const declared = Number(request.headers.get("content-length") ?? 0)
  if (Number.isFinite(declared) && declared > maxBytes) return null
  const body = request.body
  if (!body) return ""
  const reader = body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > maxBytes) {
      void reader.cancel().catch(() => {})
      return null
    }
    chunks.push(value)
  }
  return Buffer.concat(chunks).toString("utf8")
}

/** The body as bytes, with the same cap as `readBodyText`; null when over. */
export async function readBodyBytes(
  request: Request,
  maxBytes: number,
): Promise<Uint8Array | null> {
  const declared = Number(request.headers.get("content-length") ?? 0)
  if (Number.isFinite(declared) && declared > maxBytes) return null
  const body = request.body
  if (!body) return new Uint8Array()
  const reader = body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > maxBytes) {
      void reader.cancel().catch(() => {})
      return null
    }
    chunks.push(value)
  }
  return new Uint8Array(Buffer.concat(chunks))
}

/** Reads a JSON object body, or null when it is missing, too big or not an object. */
export async function readJson(
  request: Request,
  maxBytes = 32 * 1024,
): Promise<Record<string, unknown> | null> {
  const text = await readBodyText(request, maxBytes)
  if (text === null) return null
  try {
    const value: unknown = JSON.parse(text)
    return value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

export function str(value: unknown, max: number): string | null {
  return typeof value === "string" && value.length <= max ? value : null
}
