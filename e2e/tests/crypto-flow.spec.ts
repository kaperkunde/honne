import { expect, test } from "@playwright/test"

const PASSWORD = "correct horse battery staple"

test("sign-up derives keys in the browser: the password is never sent", async ({
  page,
}) => {
  const bodies: string[] = []
  const errors: string[] = []
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()))
  await page.route("**/api/account/sign-up", async (route) => {
    bodies.push(route.request().postData() ?? "")
    // No database in this test: stop after the browser has done its part.
    await route.fulfill({ status: 409, json: { error: "email_taken" } })
  })
  await page.goto("/sign-up")
  await page.getByLabel("Email", { exact: true }).fill("kevin@example.com")
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD)
  await page.getByLabel(/understand that a forgotten password/).check()
  await page.getByLabel(/16 or older/).check()
  await page.getByRole("button", { name: "Create my account" }).click()
  await expect(page.locator(".form-error")).toContainText("already an account")

  expect(bodies).toHaveLength(1)
  const body = JSON.parse(bodies[0])
  expect(bodies[0]).not.toContain(PASSWORD)
  expect(body.authKey).toMatch(/^[A-Za-z0-9_-]{43}$/)
  expect(body.userId).toMatch(/^[A-Za-z0-9_-]{22}$/)
  expect(body.key).toMatchObject({ epoch: 1, kdfOps: 3, kdfMemKib: 65536 })
  expect(body.key.publicKey).toHaveLength(43)
  expect(body.ageConfirmed).toBe(true)
  expect(body.forgetAck).toBe(true)
  // libsodium's WebAssembly ran under the CSP.
  expect(errors.filter((e) => /Content Security Policy|CSP/i.test(e))).toEqual(
    [],
  )
})

test("sign-up refuses a short password in the browser, before any request", async ({
  page,
}) => {
  let called = false
  await page.route("**/api/account/sign-up", (route) => {
    called = true
    return route.abort()
  })
  await page.goto("/sign-up")
  await page.getByLabel("Email", { exact: true }).fill("kevin@example.com")
  await page.getByLabel("Password", { exact: true }).fill("short")
  await page.getByLabel(/understand that a forgotten password/).check()
  await page.getByLabel(/16 or older/).check()
  await page.getByRole("button", { name: "Create my account" }).click()
  await expect(page.locator(".form-error")).toContainText(
    "at least 12 characters",
  )
  expect(called).toBe(false)
})

test("sign-up needs both ticks", async ({ page }) => {
  await page.goto("/sign-up")
  await page.getByLabel("Email", { exact: true }).fill("kevin@example.com")
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD)
  await page.getByRole("button", { name: "Create my account" }).click()
  await expect(page.locator(".form-error")).toContainText("16 or older")
})

test("sign-in sends a derived authKey, never the password", async ({
  page,
}) => {
  const seen: string[] = []
  await page.route("**/api/auth/params", (route) =>
    route.fulfill({
      json: { salt: "AAECAwQFBgcICQoLDA0ODw", ops: 3, mem: 65536 },
    }),
  )
  await page.route("**/api/auth/sign-in/email", async (route) => {
    seen.push(route.request().postData() ?? "")
    await route.fulfill({
      status: 401,
      json: { message: "Invalid email or password" },
    })
  })
  await page.goto("/sign-in")
  await page.getByLabel("Email", { exact: true }).fill("kevin@example.com")
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD)
  await page.getByRole("button", { name: "Sign in", exact: true }).click()
  await expect(page.locator(".form-error")).toContainText("do not match")
  expect(seen).toHaveLength(1)
  expect(seen[0]).not.toContain(PASSWORD)
  expect(JSON.parse(seen[0]).password).toMatch(/^[A-Za-z0-9_-]{43}$/)
})
