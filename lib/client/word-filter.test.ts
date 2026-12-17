import { describe, expect, it } from "vitest"

import {
  decodeWords,
  encodeWords,
  matchesFilter,
  parseWords,
  MAX_WORDS,
} from "./word-filter"

describe("word filter", () => {
  it("parses lines and commas, lower-cased and unique", () => {
    expect(parseWords("Idiot, STUPID\nidiot\n  \nbad word")).toEqual([
      "idiot",
      "stupid",
      "bad word",
    ])
    expect(
      parseWords(Array.from({ length: 80 }, (_, i) => `w${i}`).join("\n")),
    ).toHaveLength(MAX_WORDS)
  })
  it("matches any word in any field, ignoring case", () => {
    expect(matchesFilter(["idiot"], "You are an IDIOT", undefined)).toBe(true)
    expect(matchesFilter(["idiot"], "fine", "name", "a@b.c")).toBe(false)
    expect(matchesFilter([], "anything")).toBe(false)
    expect(matchesFilter(["x"], undefined, "box")).toBe(true)
  })
  it("round-trips through the sealed encoding", () => {
    expect(decodeWords(encodeWords(["a", "b"]))).toEqual(["a", "b"])
    expect(decodeWords(new Uint8Array([1, 2, 3]))).toEqual([])
  })
})
