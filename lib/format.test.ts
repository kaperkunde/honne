import { describe, expect, it } from "vitest"

import { dayLabel, longStamp, shortStamp, utcStamp } from "./format"

describe("format", () => {
  it("prints UTC to the second", () => {
    expect(utcStamp(new Date("2026-01-02T03:04:05.999Z"))).toBe(
      "2026-01-02 03:04:05",
    )
  })
  it("prints the long form", () => {
    expect(longStamp(new Date("2026-12-17T14:32:07Z"), true)).toBe(
      "17 Dec 2026, 14:32 UTC",
    )
  })
  it("prints short day labels", () => {
    const now = new Date(2026, 11, 17, 18, 0)
    expect(shortStamp(new Date(2026, 11, 17, 14, 32), now)).toBe("Today, 14:32")
    expect(shortStamp(new Date(2026, 11, 16, 9, 0), now)).toBe("Yesterday")
    expect(shortStamp(new Date(2026, 11, 12, 9, 0), now)).toBe("12 Dec")
    expect(shortStamp(new Date(2025, 11, 12, 9, 0), now)).toBe("12 Dec 2025")
    expect(dayLabel(new Date(2026, 11, 17, 1, 0), now)).toBe("today")
  })
})
