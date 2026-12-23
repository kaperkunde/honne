// A stand-in for Kaido, for the end-to-end tests: takes reports on this
// machine and answers what it took at /taken. Started by playwright.config.ts.
import { createFakeKaido } from "@kaperkunde/kaido/testing"

const [port, key] = process.argv.slice(2)
await createFakeKaido({ key, anonymous: true }).listen(Number(port))
