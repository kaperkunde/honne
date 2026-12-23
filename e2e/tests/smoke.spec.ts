import { expect, test } from "@playwright/test"

const PAGES = [
  "/",
  "/sign-up",
  "/sign-in",
  "/reset",
  "/reset/some-token",
  "/privacy",
  "/terms",
  "/r",
  "/taking-feedback",
]

test.describe("pages", () => {
  for (const path of PAGES) {
    test(`${path} makes no request to another host and has no console errors`, async ({
      page,
      baseURL,
    }) => {
      const foreign: string[] = []
      const errors: string[] = []
      page.on("request", (r) => {
        const url = r.url()
        if (
          !url.startsWith(baseURL!) &&
          !url.startsWith("data:") &&
          !url.startsWith("blob:")
        ) {
          foreign.push(url)
        }
      })
      page.on("console", (m) => m.type() === "error" && errors.push(m.text()))
      page.on("pageerror", (e) => errors.push(String(e)))
      await page.goto(path, { waitUntil: "networkidle" })
      await expect(page.locator("h1").first()).toBeVisible()
      expect(foreign).toEqual([])
      expect(errors).toEqual([])
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      )
      expect(overflow).toBeLessThanOrEqual(0)
    })
  }

  test("security headers", async ({ request }) => {
    const res = await request.get("/")
    const h = res.headers()
    expect(h["content-security-policy"]).toContain("default-src 'self'")
    expect(h["content-security-policy"]).toMatch(
      /script-src 'self' 'nonce-[^']+' 'wasm-unsafe-eval'/,
    )
    expect(h["referrer-policy"]).toBe("no-referrer")
    expect(h["x-frame-options"]).toBe("DENY")
  })

  test("the theme switch cycles system, light, dark", async ({ page }) => {
    await page.goto("/")
    const root = page.locator("html")
    const sw = page.getByRole("button", { name: /Theme:/ })
    await expect(sw).toContainText("system")
    await sw.click()
    await expect(root).toHaveAttribute("data-theme", "light")
    await sw.click()
    await expect(root).toHaveAttribute("data-theme", "dark")
    await sw.click()
    await expect(root).not.toHaveAttribute("data-theme", /.*/)
  })
})
