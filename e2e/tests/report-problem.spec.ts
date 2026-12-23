import { expect, test, type Page } from "@playwright/test"

const KAIDO = "http://127.0.0.1:3101"

const taken = async (text: string) => {
  const reports = (await (await fetch(`${KAIDO}/taken`)).json()) as {
    text: string
  }[]
  return reports.filter((r) => r.text.includes(text))
}

test.use({ viewport: { width: 390, height: 844 } })

async function openForm(page: Page) {
  await page.getByRole("button", { name: "Report a problem" }).click()
  const dialog = page.getByRole("dialog", { name: /Report a problem/ })
  await expect(dialog.getByRole("textbox").first()).toBeVisible()
  await expect(dialog).toContainText("not encrypted")
  await expect(dialog).toContainText("no longer anonymous to us")
  const box = (await dialog.boundingBox())!
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(390)
  expect(
    await dialog.evaluate((d) => d.scrollWidth - d.clientWidth),
  ).toBeLessThanOrEqual(0)
  return dialog
}

for (const [name, path, template] of [
  ["the footer", "/", "/"],
  ["the reply page", "/r", "/r"],
  ["an error page", "/q/AAAAAAAAAA", "/q/[slug]"],
] as const) {
  test(`a problem can be reported from ${name}`, async ({ page }) => {
    const errors: string[] = []
    page.on("pageerror", (e) => errors.push(String(e)))
    const text = `From ${name} ${Date.now()}`
    await page.goto(path)
    const dialog = await openForm(page)
    await dialog.getByLabel("What went wrong").fill(text)
    await dialog.getByRole("button", { name: "Send" }).click()
    await expect(dialog.getByRole("status")).toContainText("was sent")
    expect(await taken(text)).toEqual([
      {
        reporter: expect.stringMatching(/^visitor:/),
        text,
        metadata: { source: "person", page: template },
      },
    ])
    // Closed and opened again: an empty form.
    await dialog.getByRole("button", { name: "Close" }).click()
    await expect(dialog).toBeHidden()
    await openForm(page)
    await expect(dialog.getByLabel("What went wrong")).toHaveValue("")
    expect(errors).toEqual([])
  })
}
