import { fontSizeFor, segments } from "@/lib/questions/og-text"

const TONE_CLASS = {
  INDIGO: "t-indigo",
  VERMILION: "t-vermilion",
  SUN: "t-sun",
  PAPER: "t-paper",
} as const
export type PreviewTone = keyof typeof TONE_CLASS

/**
 * The share image as CSS (the design's .og card), for the live editor
 * preview. Same size table as the PNG route, so what you see is what is made.
 */
export function OgPreview({
  text,
  tone,
  host,
  small = false,
}: {
  text: string
  tone: PreviewTone
  host: string
  small?: boolean
}) {
  const shown = text.trim() || "Your question appears here."
  return (
    <div
      className={`og ${TONE_CLASS[tone]}`}
      style={small ? { borderRadius: 0, fontSize: 1 } : undefined}
      data-testid="og-preview"
    >
      <div className="og-mark" aria-hidden="true">
        本
      </div>
      <div
        className="og-q"
        style={{ fontSize: `${(fontSizeFor(shown) / 1200) * 100}cqw` }}
      >
        {segments(shown).map((s, i) =>
          s.hl ? <em key={i}>{s.text}</em> : <span key={i}>{s.text}</span>,
        )}
      </div>
      <div className="og-bot">
        <span className="og-seal">
          <i lang="ja">本</i>honne
        </span>
        {small ? null : <span>{host}</span>}
      </div>
    </div>
  )
}
