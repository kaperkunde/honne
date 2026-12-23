/**
 * The codes in Honne's links that somebody may paste into a report: a question
 * link's slug, an answer's or a question's id, a reset token, and what sits
 * behind the # of a reply link or an emailed sign-in link. The last one is
 * also found on its own, by its length.
 */
const CODES = [
  /\/(?:q|a|og|reset|questions|answers)\/([\w-]{8,})/g,
  /#[a-z]=([\w-]{8,})/g,
  /(?<![\w-])([\w-]{43})(?![\w-])/g,
]

/** Every link code in a text, to be taken out before it is sent. */
export function linkCodes(text: unknown): string[] {
  if (typeof text !== "string") return []
  return CODES.flatMap((pattern) =>
    [...text.matchAll(pattern)].map((match) => match[1]),
  )
}
