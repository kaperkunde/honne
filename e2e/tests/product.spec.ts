import { expect, test, type Page } from "@playwright/test"
import { firstLink, mailpit } from "@kaperkunde/mail/testing"

/**
 * The product, end to end, against a real database and Mailpit (CI provides
 * both). One long story: sign up, verify, ask, answer anonymously from a second
 * browser, read it, open the magic link in a fresh browser, unlock, reset the
 * password and see the old answer listed as unreadable.
 */
const PASSWORD = "correct horse battery staple"
const NEW_PASSWORD = "a brand new password for later"
const ANSWER = "Honestly, more notice before deadlines move would help me plan."
const QUESTION = "What is one thing I could do better as a teammate?"
const THREAD_ANSWER =
  "Your stand-ups run long, and the quiet people never get to speak."
const ASKER_REPLY = "Thank you. Which stand-up was the worst one for you?"
const FOLLOWUP = "The Monday one: it ran forty minutes past the plan."
const SECOND_ANSWER = "Please send the notes the same day."
const MAIL_REPLY = "Noted, I will send them by the end of the day."

test.describe.configure({ mode: "serial" })
test.setTimeout(180_000)

const mail = mailpit()
const run = Date.now().toString(36)
const email = `kevin-${run}@example.com`

async function signIn(page: Page, password: string) {
  await page.goto("/sign-in")
  await page.getByLabel("Email", { exact: true }).fill(email)
  await page.getByLabel("Password", { exact: true }).fill(password)
  await page.getByRole("button", { name: "Sign in", exact: true }).click()
  await page.waitForURL("**/dashboard")
}

test("the whole story", async ({ browser, page }) => {
  const since = new Date(Date.now() - 1000)
  await mail.clear([email])

  // Sign up, then confirm the email: question links are not live before that.
  await page.goto("/sign-up")
  await page.getByLabel("Email", { exact: true }).fill(email)
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD)
  await page.getByLabel(/understand that a forgotten password/).check()
  await page.getByLabel(/16 or older/).check()
  await page.getByRole("button", { name: "Create my account" }).click()
  await page.waitForURL("**/dashboard")
  await expect(
    page.getByText("Confirm your email to put a question link live"),
  ).toBeVisible()

  const verify = await mail.waitFor({
    to: email,
    subject: "Confirm your email",
    since,
  })
  await page.goto(firstLink(verify.Text))
  await page.goto("/dashboard")
  await expect(
    page.getByText("Confirm your email to put a question link live"),
  ).toHaveCount(0)

  // Create a question.
  await page.getByRole("link", { name: "New question" }).click()
  await page.waitForURL("**/questions/new")
  await page.getByLabel("Your question", { exact: true }).fill(QUESTION)
  await page.getByRole("button", { name: "Save question" }).click()
  await page.waitForURL("**/dashboard")
  await page
    .getByRole("button", { name: new RegExp(QUESTION.slice(0, 20)) })
    .click()
  const slugText = await page.locator(".slug .mono").first().innerText()
  const slug = slugText.split("/q/")[1].trim()
  expect(slug).toMatch(/^[A-Za-z0-9_-]{10}$/)

  // A second browser answers anonymously.
  const asker = await browser.newContext()
  const guest = await asker.newPage()
  await guest.goto(`/q/${slug}`)
  await expect(guest.getByRole("heading", { name: QUESTION })).toBeVisible()
  await expect(guest.getByText("This feedback is anonymous.")).toBeVisible()
  const bodies: string[] = []
  guest.on(
    "request",
    (r) => r.method() === "POST" && bodies.push(r.postData() ?? ""),
  )
  await guest.getByLabel("Your answer").fill(ANSWER)
  await guest.getByRole("button", { name: "Send my answer" }).click()
  await expect(
    guest.getByRole("heading", { name: /Sent\. Thank you/ }),
  ).toBeVisible()
  await expect(guest.getByText("Send another answer")).toBeVisible()
  // Stored bytes are sealed; the readable copy only travels in `mail` (notifications are on).
  const sent = JSON.parse(bodies.find((b) => b.includes("ciphertext"))!)
  expect(sent.ciphertext).not.toContain("Honestly")
  expect(Object.keys(sent.mail).sort()).toEqual(["text"])
  await asker.close()

  // The asker reads it in the dashboard (decrypted in the browser).
  await page.goto("/dashboard")
  await expect(page.getByText("1 new")).toBeVisible()
  await page
    .getByRole("button", { name: new RegExp(QUESTION.slice(0, 20)) })
    .click()
  await expect(page.getByText(/Honestly, more notice/)).toBeVisible()
  await expect(page.getByText("Anonymous").first()).toBeVisible()

  // The email carries a magic link; a fresh browser lands on the locked card.
  const notice = await mail.waitFor({
    to: email,
    subject: "New answer:",
    since,
  })
  expect(notice.Text).toContain(ANSWER.slice(0, 30))
  expect(notice.Text).toContain("Anonymous")
  expect(notice.HTML).toContain("mailto:abuse@kaperkun.de")
  expect(notice.Text).toContain("/taking-feedback")
  const link = firstLink(notice.Text)
  expect(link).toMatch(/\/a\/[^#]+#t=/)
  const fresh = await browser.newContext()
  const phone = await fresh.newPage()
  await phone.goto(link)
  await expect(
    phone.getByRole("heading", {
      name: "Enter your password to read this here",
    }),
  ).toBeVisible()
  expect(phone.url()).not.toContain("#t=")
  await phone.getByLabel("Password", { exact: true }).fill(PASSWORD)
  await phone.getByRole("button", { name: "Unlock and read" }).click()
  await expect(phone.getByText(ANSWER)).toBeVisible()
  await expect(
    phone.getByRole("article").getByRole("link", { name: "Report abuse" }),
  ).toBeVisible()
  await fresh.close()

  // Replies. A guest ticks "Allow ... to reply" and gets a private link; no
  // request carries the link's secret.
  const secrets: string[] = []
  const seen: string[] = []
  const posted: string[] = []
  const watch = (p: Page) =>
    p.on("request", (r) => {
      seen.push(`${r.method()} ${r.url()} ${r.postData() ?? ""}`)
      if (r.method() === "POST") posted.push(r.postData() ?? "")
    })
  const talker = await browser.newContext()
  const talk = await talker.newPage()
  watch(talk)
  await talk.goto(`/q/${slug}`)
  await talk.getByLabel("Your answer").fill(THREAD_ANSWER)
  await talk.getByLabel(/Allow .* to reply/).check()
  await talk.getByRole("button", { name: "Send my answer" }).click()
  await expect(
    talk.getByRole("heading", { name: "Your private reply link" }),
  ).toBeVisible()
  const replyLink = await talk
    .getByLabel("Your private reply link")
    .inputValue()
  expect(replyLink).toMatch(/\/r#k=[A-Za-z0-9_-]{43}$/)
  secrets.push(replyLink.split("#k=")[1])
  const threadSent = JSON.parse(posted.find((b) => b.includes('"reply"'))!)
  expect(Object.keys(threadSent.mail).sort()).toEqual(["text"])
  expect(Object.keys(threadSent.reply).sort()).toEqual([
    "lookupHash",
    "mailTag",
    "ownCopy",
  ])
  await talker.close()

  // The asker opens the answer and writes back.
  await page.goto("/dashboard")
  await page
    .getByRole("button", { name: new RegExp(QUESTION.slice(0, 20)) })
    .click()
  await page.getByRole("link", { name: /stand-ups run long/ }).click()
  await page.waitForURL("**/a/*")
  const threadUrl = page.url()
  await expect(
    page.getByRole("link", { name: "How to take it in" }),
  ).toHaveAttribute("href", "/taking-feedback")
  await expect(page.getByRole("heading", { name: "Replies" })).toBeVisible()
  await expect(page.getByText("They gave no email address.")).toBeVisible()
  await page.getByLabel("Your reply").fill(ASKER_REPLY)
  await page.getByRole("button", { name: "Send reply" }).click()
  await expect(page.getByText("Your reply has been left")).toBeVisible()

  // A fresh browser opens the private link, reads, and writes back.
  const reader = await browser.newContext()
  const read = await reader.newPage()
  watch(read)
  await read.goto(replyLink)
  await expect(read.getByText(THREAD_ANSWER)).toBeVisible()
  await expect(read.getByText(ASKER_REPLY)).toBeVisible()
  expect(read.url()).toContain("#k=")
  await read.getByLabel("Your reply").fill(FOLLOWUP)
  await read.getByRole("button", { name: "Send reply" }).click()
  await expect(read.getByText(FOLLOWUP)).toBeVisible()

  // The asker gets the follow-up by email, and sees it in the thread.
  const followMail = await mail.waitFor({
    to: email,
    subject: "New reply:",
    since,
  })
  expect(followMail.Text).toContain(FOLLOWUP)
  await page.goto("/dashboard")
  await expect(page.getByText("1 new reply")).toBeVisible()
  await page.goto(threadUrl)
  await expect(page.getByText(FOLLOWUP)).toBeVisible()

  // A second answer with an email address: not anonymous, and the reply is emailed.
  const maya = `maya-${run}@example.com`
  const second = await browser.newContext()
  const two = await second.newPage()
  watch(two)
  await two.goto(`/q/${slug}`)
  await two.getByLabel("Your answer").fill(SECOND_ANSWER)
  await two.getByLabel(/Your email/).fill(maya)
  await expect(
    two.getByText(/Leaving an email address means you are not anonymous/),
  ).toBeVisible()
  await two.getByLabel(/Allow .* to reply/).check()
  await expect(two.getByText(/not end-to-end encrypted/)).toBeVisible()
  await two.getByRole("button", { name: "Send my answer" }).click()
  await expect(
    two.getByRole("heading", { name: "Your private reply link" }),
  ).toBeVisible()
  secrets.push(
    (await two.getByLabel("Your private reply link").inputValue()).split(
      "#k=",
    )[1],
  )
  await second.close()
  await page.goto("/dashboard")
  await page
    .getByRole("button", { name: new RegExp(QUESTION.slice(0, 20)) })
    .click()
  await page.getByRole("link", { name: /same day/ }).click()
  await page.waitForURL("**/a/*")
  await expect(page.getByText(/not end-to-end encrypted/)).toBeVisible()
  await page.getByLabel("Your reply").fill(MAIL_REPLY)
  await page.getByRole("button", { name: "Send reply" }).click()
  await expect(page.getByText(`Sent, and emailed to ${maya}.`)).toBeVisible()
  const replyMail = await mail.waitFor({
    to: maya,
    subject: "A reply to your answer",
    since,
  })
  expect(replyMail.Text).toContain(MAIL_REPLY)
  expect(replyMail.Text).not.toContain("#k=")
  // The reply email names no question link: a thread must not hand out the current one.
  expect(replyMail.Text).not.toContain("/q/")
  expect(replyMail.HTML).not.toContain("#k=")

  // The asker closes replies on the first thread; the guest sees it.
  await page.goto(threadUrl)
  await page.getByRole("button", { name: "Close replies" }).click()
  await expect(
    page.getByText("Replies are closed on this answer"),
  ).toBeVisible()
  await read.getByRole("button", { name: "Check for new replies" }).click()
  await expect(read.getByText(/closed this thread/)).toBeVisible()

  // Deleting an answer takes its thread with it: the link then says so.
  await page.getByRole("button", { name: "Delete", exact: true }).click()
  await page.getByRole("button", { name: "Yes, delete this answer" }).click()
  await page.waitForURL("**/dashboard?q=*")
  await read.getByRole("button", { name: "Check for new replies" }).click()
  await expect(read.getByText(/no longer here/).first()).toBeVisible()
  await reader.close()
  await page.getByRole("link", { name: /same day/ }).click()
  await page.getByRole("button", { name: "Delete", exact: true }).click()
  await page.getByRole("button", { name: "Yes, delete this answer" }).click()
  await page.waitForURL("**/dashboard?q=*")

  // Neither link secret was in any request, in a URL or a body.
  for (const secret of secrets)
    for (const entry of seen) expect(entry).not.toContain(secret)

  // Forgot the password: reset, then the old answer is listed as unreadable.
  await page.getByRole("button", { name: "Sign out" }).first().click()
  await page.goto("/reset")
  await page.getByLabel("Email", { exact: true }).fill(email)
  await page.getByRole("button", { name: "Email me a reset link" }).click()
  const reset = await mail.waitFor({
    to: email,
    subject: "Reset your Honne password",
    since,
  })
  await page.goto(firstLink(reset.Text))
  await page.getByLabel("New password", { exact: true }).fill(NEW_PASSWORD)
  await page.getByLabel(/old answers can no longer be read/).check()
  await page.getByRole("button", { name: /Set new password/ }).click()
  await page.waitForURL("**/sign-in?reset=1")
  await signIn(page, NEW_PASSWORD)
  // New device state after a reset: unlock with the new password if asked.
  const unlock = page.getByLabel("Password", { exact: true })
  if (await unlock.isVisible().catch(() => false)) {
    await unlock.fill(NEW_PASSWORD)
    await page.getByRole("button", { name: "Unlock" }).click()
  }
  await page
    .getByRole("button", { name: new RegExp(QUESTION.slice(0, 20)) })
    .click()
  await expect(page.getByTestId("legacy-group")).toContainText(
    "1 answer from before your password reset",
  )
})
