import { createFakeKaido } from "@kaperkunde/kaido/testing"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const smtp = vi.hoisted(() => ({ send: vi.fn() }))
vi.mock("@kaperkunde/mail", () => ({ createMailer: () => smtp }))

import { mailer } from "@/lib/email"

import {
  databaseUnreachable,
  mailUnreachable,
  reportFailure,
  reportNotSaved,
  resetFailures,
} from "./failures"
import { resetKaido } from "./kaido"

const fake = createFakeKaido({ anonymous: true })
const settled = () => new Promise((resolve) => setTimeout(resolve, 20))
const failed = (code: string, message = "secret@example.com") =>
  Object.assign(new Error(message), { code })

beforeEach(() => {
  fake.reset()
  vi.stubEnv("KAIDO_URL", fake.url)
  vi.stubEnv("KAIDO_API_KEY", fake.key)
  vi.stubGlobal("fetch", fake.fetch)
  vi.spyOn(console, "warn").mockImplementation(() => {})
  resetKaido()
  resetFailures()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  resetKaido()
})

describe("reportFailure", () => {
  it("files one report per kind and per day", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-23T10:00Z") })
    await reportFailure("database-unreachable", "45028")
    await reportFailure("database-unreachable", "45012")
    await reportFailure("mail-unreachable", "EDNS")
    expect(fake.reports.map((r) => r.metadata)).toEqual([
      { source: "server", problem: "database-unreachable", code: "45028" },
      { source: "server", problem: "mail-unreachable", code: "EDNS" },
    ])
    expect(fake.reports[0].email).toBeUndefined()
    vi.setSystemTime(new Date("2026-12-24T00:01Z"))
    await reportFailure("database-unreachable", "45028")
    expect(fake.reports).toHaveLength(3)
  })

  it("does not file it again after a restart on the same day", async () => {
    await reportFailure("mail-unreachable")
    resetFailures()
    await reportFailure("mail-unreachable")
    expect(fake.requests).toHaveLength(2)
    expect(fake.reports).toHaveLength(1)
  })

  it("offers a report that was not taken again, but not at once", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-23T10:00Z") })
    fake.answerNext({ status: 403 })
    await reportFailure("mail-unreachable")
    await reportFailure("mail-unreachable")
    expect(fake.requests).toHaveLength(1)
    vi.setSystemTime(new Date("2026-12-23T10:11Z"))
    await reportFailure("mail-unreachable")
    expect(fake.reports).toHaveLength(1)
  })

  it("sends nothing without settings", async () => {
    vi.stubEnv("KAIDO_API_KEY", "")
    resetKaido()
    await reportFailure("mail-unreachable")
    expect(fake.requests).toHaveLength(0)
  })
})

describe("what counts", () => {
  it("knows a database that is away, as the adapter and as Prisma say it", () => {
    const cause = { kind: "mysql", code: 45028 }
    expect(databaseUnreachable({ cause })).toBe("45028")
    expect(
      databaseUnreachable({
        code: "P2039",
        meta: { driverAdapterError: { cause } },
      }),
    ).toBe("45028")
    expect(databaseUnreachable({ code: "P2028" })).toBe("P2028")
    expect(databaseUnreachable({ code: "P2002" })).toBeNull()
    expect(databaseUnreachable(undefined)).toBeNull()
  })

  it("reports a mail server that is away, with nothing of the error but its code", async () => {
    smtp.send.mockRejectedValue(failed("ESOCKET"))
    await expect(
      mailer.send({ to: "secret@example.com" } as never),
    ).rejects.toThrow()
    await settled()
    expect(fake.reports).toHaveLength(1)
    expect(fake.reports[0].metadata?.code).toBe("ESOCKET")
    expect(JSON.stringify(fake.reports)).not.toContain("secret@")
  })

  it("does not call one refused address a mail server that is away", async () => {
    expect(mailUnreachable(failed("EENVELOPE"))).toBeNull()
    smtp.send.mockRejectedValue(failed("EENVELOPE"))
    await expect(mailer.send({} as never)).rejects.toThrow()
    await settled()
    expect(fake.reports).toHaveLength(0)
  })

  it("reports a lost answer once, and not when something else explains it", async () => {
    reportNotSaved(failed("ESOCKET"))
    reportNotSaved({ cause: { code: 45028 } })
    reportNotSaved(failed("P2003"))
    await settled()
    expect(fake.reports).toHaveLength(0)
    reportNotSaved(failed("P2000"))
    reportNotSaved(new Error("the text of an answer"))
    await settled()
    expect(fake.reports).toHaveLength(1)
    expect(fake.reports[0].metadata?.problem).toBe("answer-not-saved")
    expect(JSON.stringify(fake.reports)).not.toContain("text of an answer")
  })
})
