const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
]

const two = (n: number) => String(n).padStart(2, "0")

/** `2026-12-17 14:32:07`: UTC, to the second. For reports. */
export function utcStamp(date: Date): string {
  return (
    `${date.getUTCFullYear()}-${two(date.getUTCMonth() + 1)}-${two(date.getUTCDate())} ` +
    `${two(date.getUTCHours())}:${two(date.getUTCMinutes())}:${two(date.getUTCSeconds())}`
  )
}

/** "17 Dec 2026, 14:32" in the given zone (UTC in emails). */
export function longStamp(date: Date, utc = false): string {
  const get = utc
    ? {
        d: date.getUTCDate(),
        m: date.getUTCMonth(),
        y: date.getUTCFullYear(),
        h: date.getUTCHours(),
        i: date.getUTCMinutes(),
      }
    : {
        d: date.getDate(),
        m: date.getMonth(),
        y: date.getFullYear(),
        h: date.getHours(),
        i: date.getMinutes(),
      }
  return `${get.d} ${MONTHS[get.m]} ${get.y}, ${two(get.h)}:${two(get.i)}${utc ? " UTC" : ""}`
}

/** "Today, 14:32", "Yesterday", "12 Dec", or "12 Dec 2025" for older years. Browser local time. */
export function shortStamp(date: Date, now = new Date()): string {
  const day = (d: Date) =>
    new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const diff = Math.round((day(now) - day(date)) / 86_400_000)
  if (diff === 0)
    return `Today, ${two(date.getHours())}:${two(date.getMinutes())}`
  if (diff === 1) return "Yesterday"
  const base = `${date.getDate()} ${MONTHS[date.getMonth()]}`
  return date.getFullYear() === now.getFullYear()
    ? base
    : `${base} ${date.getFullYear()}`
}

/** "today", "yesterday", "9 Dec" or "9 Dec 2025": for "last <day>" in the question list. */
export function dayLabel(date: Date, now = new Date()): string {
  const s = shortStamp(date, now)
  if (s.startsWith("Today")) return "today"
  if (s === "Yesterday") return "yesterday"
  return s
}
