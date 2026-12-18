import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"

import { describe, expect, it } from "vitest"

const root = path.join(import.meta.dirname, "migrations")
const first = readdirSync(root)
  .filter((d) => !d.endsWith(".toml"))
  .sort()[0]
const sql = readFileSync(path.join(root, first, "migration.sql"), "utf8")
const replies = readFileSync(
  path.join(root, "20261218000000_replies", "migration.sql"),
  "utf8",
)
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

  it("adds the reply tables in a second, additive migration", () => {
    expect(
      readdirSync(root)
        .filter((d) => !d.endsWith(".toml"))
        .sort(),
    ).toEqual(["20261217000000_init", "20261218000000_replies"])
    for (const m of ["ReplyThread", "ReplyMessage"]) {
      expect(schema).toContain(`model ${m} {`)
      expect(replies).toContain(`CREATE TABLE \`${m}\``)
    }
    expect(replies).toMatch(
      /UNIQUE INDEX `ReplyThread_lookupHash_key`\(`lookupHash`\)/,
    )
    expect(replies).toContain("`mailTag` VARBINARY(32) NOT NULL")
    expect(replies).toMatch(/INDEX `ReplyMessage_answerId_createdAt_idx`/)
    // Only the two new tables are touched: no ALTER of an existing table's columns,
    // and the only ALTERs are the two foreign keys on the new tables.
    const alters = replies.match(/^ALTER TABLE .*$/gm) ?? []
    expect(alters).toHaveLength(2)
    for (const a of alters) {
      expect(a).toMatch(/^ALTER TABLE `Reply(Thread|Message)` ADD CONSTRAINT/)
      expect(a).toContain("ON DELETE CASCADE")
    }
    expect(replies).not.toMatch(/DROP |MODIFY |CHANGE |RENAME /)
  })

  it("keeps no IP, user agent, name or email on a thread or a message", () => {
    for (const m of ["ReplyThread", "ReplyMessage"]) {
      const model = new RegExp(`model ${m} \\{[\\s\\S]*?\\n\\}`).exec(
        schema,
      )![0]
      const columns = model
        .split("\n")
        .filter((l) => /^\s+\w+\s+\S/.test(l) && !l.trim().startsWith("//"))
        .map((l) => l.trim().split(/\s+/)[0].toLowerCase())
      for (const bad of ["ip", "ipaddress", "useragent", "name", "email"])
        expect(columns, `${m}.${bad}`).not.toContain(bad)
    }
  })

  it("leaves the Answer table's columns alone: the thread is a relation only", () => {
    const answer = /model Answer \{[\s\S]*?\n\}/.exec(schema)![0]
    expect(answer).toMatch(/thread\s+ReplyThread\?/)
    expect(answer).not.toMatch(/\b(lookupHash|ownCopy|closedAt)\b/)
  })
})
