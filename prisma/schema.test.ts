import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"

import { describe, expect, it } from "vitest"

const root = path.join(import.meta.dirname, "migrations")
const first = readdirSync(root)
  .filter((d) => !d.endsWith(".toml"))
  .sort()[0]
const sql = readFileSync(path.join(root, first, "migration.sql"), "utf8")
const schema = readFileSync(
  path.join(import.meta.dirname, "schema.prisma"),
  "utf8",
)

describe("schema", () => {
  it("makes Question.slug case-sensitive in the first migration", () => {
    expect(sql).toMatch(
      /`slug` VARCHAR\(16\) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL/,
    )
    expect(sql).toMatch(/UNIQUE INDEX `Question_slug_key`\(`slug`\)/)
  })

  it("has every planned model", () => {
    for (const m of [
      "User",
      "Session",
      "Account",
      "Verification",
      "Passkey",
      "UserKey",
      "Question",
      "QuestionImage",
      "Answer",
      "MagicLink",
      "JobRun",
    ]) {
      expect(schema).toContain(`model ${m} {`)
      expect(sql).toContain(`CREATE TABLE \`${m}\``)
    }
  })

  it("keeps no IP, user agent, name or email on an answer", () => {
    const answer = /model Answer \{[\s\S]*?\n\}/.exec(schema)![0]
    expect(answer).not.toMatch(/\b(ip|ipAddress|userAgent|name|email)\b\s+\w/i)
    expect(answer).toContain("@db.DateTime(0)")
  })

  it("stores tokens only as hashes", () => {
    expect(schema).toMatch(/tokenHash\s+Bytes\s+@unique/)
    expect(schema).not.toMatch(/MagicLink \{[^}]*\btoken\s+String/)
  })
})
