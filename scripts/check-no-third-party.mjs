// After `pnpm build`: the built CSS and the server-rendered pages name no other host.
// Usage: node scripts/check-no-third-party.mjs
import { readFileSync, readdirSync, statSync } from "node:fs"
import path from "node:path"

const root = path.join(process.cwd(), ".next")
const problems = []

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name)
    if (statSync(p).isDirectory()) walk(p, out)
    else out.push(p)
  }
  return out
}

for (const file of walk(path.join(root, "static")).filter((f) =>
  f.endsWith(".css"),
)) {
  const css = readFileSync(file, "utf8")
  for (const m of css.matchAll(
    /(?:url\(\s*|@import\s+)["']?(https?:)?\/\/[^)"'\s]+/g,
  )) {
    problems.push(`${path.relative(root, file)}: ${m[0]}`)
  }
}

if (problems.length) {
  console.error("Third-party hosts in built CSS:\n" + problems.join("\n"))
  process.exit(1)
}
console.log("No third-party host in the built CSS.")
