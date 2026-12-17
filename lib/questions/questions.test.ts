import { describe, expect, it } from "vitest"

import { fontSizeFor, segments, stripStars, OG_SIZE } from "./og-text"
import { SLUG_RE, newSlug } from "./slug"
import { cleanNote, cleanQuestion, isTone } from "./validate"

describe("slug", () => {
  it("is 10 base64url characters and does not repeat", () => {
    const seen = new Set(Array.from({ length: 500 }, newSlug))
    expect(seen.size).toBe(500)
    for (const s of seen) expect(s).toMatch(SLUG_RE)
  })
})

describe("question fields", () => {
  it("trims and caps the question", () => {
    expect(cleanQuestion("  hello   there ")).toBe("hello there")
    expect(cleanQuestion("")).toBeNull()
    expect(cleanQuestion("x".repeat(201))).toBeNull()
    expect(cleanQuestion("x".repeat(200))).not.toBeNull()
    expect(cleanQuestion(5)).toBeNull()
  })
  it("treats an empty note as none and rejects a long one", () => {
    expect(cleanNote("  ")).toBeNull()
    expect(cleanNote("hi")).toBe("hi")
    expect(cleanNote("x".repeat(1001))).toBeUndefined()
    expect(cleanNote(undefined)).toBeUndefined()
  })
  it("knows the four tones", () => {
    expect(isTone("SUN")).toBe(true)
    expect(isTone("PINK")).toBe(false)
  })
})

describe("share image text", () => {
  it("highlights *starred* words and strips stars elsewhere", () => {
    expect(segments("What could I do *better* as a teammate?")).toEqual([
      { text: "What could I do ", hl: false },
      { text: "better", hl: true },
      { text: " as a teammate?", hl: false },
    ])
    expect(
      segments("a * b")
        .map((s) => s.text)
        .join(""),
    ).toBe("a  b")
    expect(stripStars("do *better* now")).toBe("do better now")
  })

  it("steps the font size down as the question grows, to a floor", () => {
    const sizes = [20, 80, 140, 200].map((n) => fontSizeFor("a".repeat(n)))
    expect(sizes).toEqual([112, 80, 56, 49])
    expect(sizes).toEqual([...sizes].sort((a, b) => b - a))
    expect(fontSizeFor("a".repeat(400))).toBe(49)
    // stars do not count towards the length
    expect(fontSizeFor("*" + "a".repeat(24) + "*")).toBe(112)
  })

  it("keeps the card at 1200x630", () => {
    expect(OG_SIZE).toEqual({ width: 1200, height: 630 })
  })
})
