import { CAPS } from "@/lib/limits"

export const TONES = ["INDIGO", "VERMILION", "SUN", "PAPER"] as const
export type Tone = (typeof TONES)[number]

export function isTone(value: unknown): value is Tone {
  return (
    typeof value === "string" && (TONES as readonly string[]).includes(value)
  )
}

/** The question text, 1 to 200 characters after trimming, or null. */
export function cleanQuestion(value: unknown): string | null {
  if (typeof value !== "string") return null
  const text = value.trim().replace(/\s+/g, " ")
  return text.length >= 1 && text.length <= CAPS.question ? text : null
}

/** The note: "" means none (null); undefined is not a note; null is a bad value. */
export function cleanNote(value: unknown): string | null | undefined {
  if (value === undefined) return undefined
  if (value === null) return null
  if (typeof value !== "string") return undefined
  const note = value.trim()
  if (note.length > CAPS.note) return undefined
  return note === "" ? null : note
}
