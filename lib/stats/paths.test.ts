import { readdirSync, statSync } from "node:fs"
import { join, relative } from "node:path"

import { describe, expect, it } from "vitest"

import { isAnswererPath, templatePath } from "./paths"

/** Every page.tsx under app/, as the route it serves (`/q/[slug]`). */
function appPages(dir = join(process.cwd(), "app")): string[] {
  const out: string[] = []
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) out.push(...appPages(full))
    else if (name === "page.tsx") {
      const route = "/" + relative(join(process.cwd(), "app"), dir)
      out.push(route === "/." ? "/" : route.replace(/\\/g, "/"))
    }
  }
  return out
}

describe("templatePath", () => {
  it("collapses every dynamic route to its template", () => {
    expect(templatePath("/q/Tk3x9_aQ2m")).toBe("/q/[slug]")
    expect(templatePath("/a/cm1x8answerid")).toBe("/a/[answerId]")
    expect(templatePath("/reset/0123456789abcdef")).toBe("/reset/[token]")
    expect(templatePath("/questions/cmq123/edit")).toBe("/questions/[id]/edit")
  })

  it("keeps static pages and is idempotent on templates", () => {
    for (const page of [
      "/",
      "/dashboard",
      "/sign-up",
      "/questions/new",
      "/reset",
      "/privacy/kaperkunde",
    ])
      expect(templatePath(page)).toBe(page)
    expect(templatePath("/q/[slug]")).toBe("/q/[slug]")
  })

  it("drops query strings, fragments and trailing slashes", () => {
    expect(templatePath("/q/Tk3x9_aQ2m?utm_source=x#t=secret")).toBe(
      "/q/[slug]",
    )
    expect(templatePath("/dashboard/?q=cmq123")).toBe("/dashboard")
    expect(templatePath("//q//abc/")).toBe("/q/[slug]")
  })

  it("does not record what is not one of Honne's pages", () => {
    for (const path of [
      "/api/q/abc/answers",
      "/og/abc/1",
      "/q/abc/extra",
      "/q",
      "/a",
      "/some-typed-slug",
      "/questions/abc",
      "https://evil.example/q/abc",
      "",
      "q/abc",
    ])
      expect(templatePath(path)).toBeNull()
    expect(templatePath(undefined)).toBeNull()
  })

  it("knows every page in app/, with the template carrying no id", () => {
    const pages = appPages()
    expect(pages).toContain("/q/[slug]")
    for (const route of pages) {
      // A real address for the route: each [param] becomes an arbitrary value.
      const real = route.replace(/\[[^\]]+\]/g, "x1y2z3")
      expect(templatePath(real), route).toBe(route)
    }
  })

  it("records the reply page as /r, with the fragment cut off", () => {
    expect(templatePath("/r")).toBe("/r")
    expect(templatePath("/r#k=abc")).toBe("/r")
    expect(templatePath("/r/x")).toBeNull()
  })

  it("marks only the answerers' pages", () => {
    expect(isAnswererPath("/q/[slug]")).toBe(true)
    expect(isAnswererPath("/r")).toBe(true)
    expect(isAnswererPath("/a/[answerId]")).toBe(false)
  })
})
