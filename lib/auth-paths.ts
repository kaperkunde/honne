/**
 * The Better Auth endpoints Honne exposes. Everything else is refused, because
 * some built-ins would break the key model: `/reset-password` and
 * `/change-password` would change the password hash without re-wrapping or
 * rotating the key, and `/sign-up/email` would create an account with no key.
 * Those go through /api/account/* instead.
 */
const GET_PATHS = [
  /^\/get-session$/,
  /^\/verify-email$/,
  /^\/list-sessions$/,
  /^\/passkey\/generate-authenticate-options$/,
  /^\/passkey\/generate-register-options$/,
  /^\/passkey\/list-user-passkeys$/,
]

const POST_PATHS = [
  /^\/sign-in\/email$/,
  /^\/sign-out$/,
  /^\/request-password-reset$/,
  /^\/send-verification-email$/,
  /^\/update-user$/,
  /^\/revoke-session$/,
  /^\/revoke-sessions$/,
  /^\/revoke-other-sessions$/,
  /^\/passkey\/verify-authentication$/,
  /^\/passkey\/verify-registration$/,
  /^\/passkey\/delete-passkey$/,
  /^\/passkey\/update-passkey$/,
]

export function isAllowedAuthPath(method: string, path: string): boolean {
  if (method === "GET") return GET_PATHS.some((p) => p.test(path))
  if (method === "POST") return POST_PATHS.some((p) => p.test(path))
  return false
}
