import { redact } from "@kaperkunde/kaido"
import { describe, expect, it } from "vitest"

import { linkCodes } from "./codes"

const SECRET = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNO-_"
const clean = (text: string) => redact(text, linkCodes(text))

describe("linkCodes", () => {
  it.each([
    ["a question link", "See https://honne.test/q/Tk3x9_aQ2m.", "Tk3x9_aQ2m"],
    ["a slug that ends in a dash", "honne.test/q/-k3x9_aQ2-", "-k3x9_aQ2-"],
    ["a slug named again", "/q/Tk3x9_aQ2m, so Tk3x9_aQ2m", "Tk3x9_aQ2m"],
    ["a share image", "/og/Tk3x9_aQ2m/3", "Tk3x9_aQ2m"],
    ["a reply link", `https://honne.test/r#k=${SECRET}`, SECRET],
    ["a reply link without https", `honne.test/r#k=${SECRET} fails`, SECRET],
    ["a sign-in link", `honne.test/a/cm1x8answer#t=${SECRET}`, SECRET],
    ["an answer's id", "honne.test/a/cm1x8answer", "cm1x8answer"],
    ["a reset link", "/reset/0123456789abcdef", "0123456789abcdef"],
    ["a key on its own", `my key is ${SECRET}`, SECRET],
  ])("takes out %s", (_name, text, code) => {
    expect(text).toContain(code)
    expect(clean(text)).not.toContain(code)
  })

  it("leaves ordinary words alone", () => {
    const text = "The and/or button on /questions/new and /dashboard is broken."
    expect(clean(text)).toBe(text)
    expect(linkCodes(undefined)).toEqual([])
  })
})
