/**
 * The Content-Security-Policy. No third-party host anywhere: fonts are our own
 * files, there is no third-party script, and the browser only talks to this
 * origin (the statistics beacon posts to /api/stats; the server forwards it).
 * 'wasm-unsafe-eval' is for libsodium's WebAssembly. A nonce covers Next's own
 * inline scripts and the theme script.
 */
export function buildCsp(nonce: string, dev = false): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'wasm-unsafe-eval'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "base-uri 'none'",
    "form-action 'self'",
  ].join("; ")
}

export const STATIC_SECURITY_HEADERS: Record<string, string> = {
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
  "Cross-Origin-Opener-Policy": "same-origin",
  // The site is https only; a proxy that also sends this does no harm.
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
}
