/** Small helpers for route handlers. Request bodies are never logged. */
export const NO_STORE = { "Cache-Control": "no-store" } as const

export function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: NO_STORE })
}

export function badRequest(code = "bad_request"): Response {
  return json({ error: code }, 400)
}

/** Reads a JSON object body, or null when it is missing, too big or not an object. */
export async function readJson(
  request: Request,
  maxBytes = 32 * 1024,
): Promise<Record<string, unknown> | null> {
  const text = await request.text()
  if (text.length > maxBytes) return null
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
