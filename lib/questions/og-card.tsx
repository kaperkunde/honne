import { readFile } from "node:fs/promises"
import path from "node:path"

import { ImageResponse } from "next/og"

import { OG_SIZE, fontSizeFor, segments } from "./og-text"
import type { Tone } from "./validate"

const TONES: Record<
  Tone,
  {
    bg: string
    fg: string
    hl: string
    ring: boolean
    seal: string
    sealFg: string
  }
> = {
  INDIGO: {
    bg: "#28496f",
    fg: "#f7f4ee",
    hl: "#f2c14e",
    ring: false,
    seal: "#c93a27",
    sealFg: "#ffffff",
  },
  PAPER: {
    bg: "#f7f4ee",
    fg: "#1d2130",
    hl: "#f2c14e",
    ring: true,
    seal: "#c93a27",
    sealFg: "#ffffff",
  },
  VERMILION: {
    bg: "#c93a27",
    fg: "#ffffff",
    hl: "#ffe08a",
    ring: false,
    seal: "#ffffff",
    sealFg: "#c93a27",
  },
  SUN: {
    bg: "#f2c14e",
    fg: "#1d2130",
    hl: "#ffffff",
    ring: false,
    seal: "#c93a27",
    sealFg: "#ffffff",
  },
}

let fonts: Promise<{ zen: Buffer; figtree: Buffer }> | undefined
function loadFonts() {
  const dir = path.join(process.cwd(), "assets", "fonts")
  fonts ??= Promise.all([
    readFile(path.join(dir, "ZenMaruGothic-Black.ttf")),
    readFile(path.join(dir, "Figtree-Bold.ttf")),
  ]).then(([zen, figtree]) => ({ zen, figtree }))
  return fonts
}

/** Words of the question as flex items, so a `*starred*` run can carry the yellow underline. */
function words(text: string, hl: string, fg: string, size: number) {
  const items: { word: string; hl: boolean }[] = []
  for (const seg of segments(text)) {
    for (const w of seg.text.split(/\s+/).filter(Boolean)) {
      items.push({ word: w, hl: seg.hl })
    }
  }
  return items.map((it, i) => (
    <div
      key={i}
      style={{
        display: "flex",
        marginRight: size * 0.26,
        color: fg,
        padding: it.hl ? `0 ${size * 0.08}px` : 0,
        ...(it.hl
          ? {
              backgroundImage: `linear-gradient(to bottom, transparent 62%, ${hl} 62%, ${hl} 92%, transparent 92%)`,
            }
          : {}),
      }}
    >
      {it.word}
    </div>
  ))
}

const lru = new Map<string, ArrayBuffer>()
const LRU_MAX = 64

/** The generated share image: the question, big and bold, on a tone. 1200x630 PNG. */
export async function renderOgCard(
  text: string,
  tone: Tone,
): Promise<Response> {
  const key = `${tone}\n${text}`
  const hit = lru.get(key)
  if (hit) {
    lru.delete(key)
    lru.set(key, hit)
    return new Response(hit.slice(0), {
      headers: { "Content-Type": "image/png" },
    })
  }
  const res = await draw(text, tone)
  const bytes = await res.arrayBuffer()
  lru.set(key, bytes)
  if (lru.size > LRU_MAX) lru.delete(lru.keys().next().value as string)
  return new Response(bytes.slice(0), {
    headers: { "Content-Type": "image/png" },
  })
}

async function draw(text: string, tone: Tone): Promise<Response> {
  const t = TONES[tone]
  const size = fontSizeFor(text)
  const { zen, figtree } = await loadFonts()
  return new ImageResponse(
    <div
      style={{
        width: OG_SIZE.width,
        height: OG_SIZE.height,
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "66px 72px 54px",
        background: t.bg,
        color: t.fg,
        position: "relative",
        fontFamily: "Zen",
        ...(t.ring ? { boxShadow: "inset 0 0 0 6px #1d2130" } : {}),
      }}
    >
      <div
        style={{
          position: "absolute",
          right: 36,
          top: -48,
          fontSize: 408,
          fontWeight: 900,
          lineHeight: 1,
          opacity: 0.12,
          display: "flex",
        }}
      >
        本
      </div>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          margin: "auto 0",
          fontSize: size,
          fontWeight: 900,
          lineHeight: 1.1,
          letterSpacing: "-0.025em",
        }}
      >
        {words(text, t.hl, t.fg, size)}
      </div>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          fontFamily: "Figtree",
          fontWeight: 700,
          fontSize: 29,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            fontFamily: "Zen",
            fontWeight: 900,
            fontSize: 41,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: 65,
              height: 65,
              borderRadius: 14,
              background: t.seal,
              color: t.sealFg,
              fontSize: 38,
              marginRight: 17,
              transform: "rotate(-5deg)",
            }}
          >
            本
          </div>
          honne
        </div>
        <div style={{ display: "flex" }}>honne.kaperkun.de</div>
      </div>
    </div>,
    {
      ...OG_SIZE,
      fonts: [
        { name: "Zen", data: zen, weight: 900, style: "normal" },
        { name: "Figtree", data: figtree, weight: 700, style: "normal" },
      ],
    },
  )
}
