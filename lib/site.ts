import { siteUrlFrom } from "@kaperkunde/next-kit"

/** The public origin, without a trailing slash. */
export function getSiteUrl(): string {
  return siteUrlFrom(["HONNE_SITE_URL"], {
    fallback: "http://localhost:3000",
  })
}

/** Where abuse reports go; self-hosters set their own. */
export function getAbuseEmail(): string {
  return process.env.HONNE_ABUSE_EMAIL?.trim() || "abuse@kaperkun.de"
}
