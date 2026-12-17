/** One run of the question text; `hl` runs are the `*starred*` words. */
export type Segment = { text: string; hl: boolean }

/** `*word*` marks the highlighted words of the share image. */
export function segments(text: string): Segment[] {
  const out: Segment[] = []
  const re = /\*([^*]+)\*/g
  let at = 0
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > at) out.push({ text: text.slice(at, m.index), hl: false })
    out.push({ text: m[1], hl: true })
    at = m.index + m[0].length
  }
  if (at < text.length) out.push({ text: text.slice(at), hl: false })
  // Stray stars that did not pair up are dropped.
  return out
    .map((s) => ({ ...s, text: s.text.replace(/\*/g, "") }))
    .filter((s) => s.text !== "")
}

/** The question without stars: what every other place shows. */
export function stripStars(text: string): string {
  return text.replace(/\*/g, "")
}

/** Share-image width and height. */
export const OG_SIZE = { width: 1200, height: 630 } as const

/**
 * Font size in px for the 1200 px wide card, by text length. Satori has no
 * container units or balanced wrapping, so the design's 8.6cqw (103 px) is a
 * table: the shortest text is largest, down to a floor that still fits 200
 * characters in the card.
 */
const SIZE_TABLE: readonly (readonly [maxChars: number, px: number])[] = [
  [24, 112],
  [48, 96],
  [80, 80],
  [120, 66],
  [160, 56],
  [200, 49],
]

export function fontSizeFor(text: string): number {
  const n = stripStars(text).length
  for (const [max, px] of SIZE_TABLE) if (n <= max) return px
  return SIZE_TABLE[SIZE_TABLE.length - 1][1]
}
