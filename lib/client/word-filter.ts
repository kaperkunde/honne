"use client"

import { useEffect, useState } from "react"

import { fromB64, fromUtf8, utf8 } from "@/lib/crypto/encoding"
import { useVault } from "@/lib/vault/use-vault"

export const MAX_WORDS = 50
export const MAX_WORD_LENGTH = 40

/** Words as typed: one per line or comma separated; trimmed, lower-cased, unique. */
export function parseWords(input: string): string[] {
  const seen = new Set<string>()
  for (const raw of input.split(/[\n,]+/)) {
    const w = raw.trim().toLowerCase().slice(0, MAX_WORD_LENGTH)
    if (w) seen.add(w)
  }
  return [...seen].slice(0, MAX_WORDS)
}

/** True when any of the texts contains any word (case-insensitive, as a plain substring). */
export function matchesFilter(
  words: readonly string[],
  ...texts: (string | undefined)[]
): boolean {
  if (words.length === 0) return false
  const hay = texts.filter(Boolean).join("\n").toLowerCase()
  return words.some((w) => hay.includes(w))
}

export function encodeWords(words: readonly string[]): Uint8Array {
  return utf8(JSON.stringify({ v: 1, words }))
}

export function decodeWords(bytes: Uint8Array): string[] {
  try {
    const parsed = JSON.parse(fromUtf8(bytes)) as {
      v?: number
      words?: unknown
    }
    if (parsed.v !== 1 || !Array.isArray(parsed.words)) return []
    return parsed.words
      .filter((w): w is string => typeof w === "string")
      .slice(0, MAX_WORDS)
  } catch {
    return []
  }
}

/** The asker's word list, opened in this browser. Empty until unlocked or when none is set. */
export function useWordFilter(): { words: string[]; loaded: boolean } {
  const vault = useVault()
  const [state, setState] = useState<{ words: string[]; loaded: boolean }>({
    words: [],
    loaded: false,
  })
  const unlocked = vault.status === "unlocked"
  useEffect(() => {
    if (!unlocked) return
    let live = true
    void (async () => {
      try {
        const res = await fetch("/api/account/settings", {
          credentials: "same-origin",
        })
        const body = (await res.json()) as { wordFilter: string | null }
        const words = body.wordFilter
          ? decodeWords(await vault.open(fromB64(body.wordFilter)))
          : []
        if (live) setState({ words, loaded: true })
      } catch {
        if (live) setState({ words: [], loaded: true })
      }
    })()
    return () => {
      live = false
    }
  }, [unlocked, vault])
  return state
}
