import { randomBytes } from "node:crypto"

import { defineConfig } from "@playwright/test"
import { appPlaywrightConfig } from "@kaperkunde/config/playwright"

const port = 3100
// "Report a problem" goes to a stand-in on this machine, never to a real Kaido.
const kaido = { url: "http://127.0.0.1:3101", key: "kd_test_key" }

export default defineConfig(
  appPlaywrightConfig({
    use: { baseURL: `http://localhost:${port}` },
    webServer: [
      {
        command: `node e2e/fake-kaido.mjs 3101 ${kaido.key}`,
        url: `${kaido.url}/taken`,
        reuseExistingServer: !process.env.CI,
      },
      {
        command: `pnpm build && pnpm start -p ${port}`,
        url: `http://localhost:${port}/`,
        reuseExistingServer: !process.env.CI,
        // Links in emails use HONNE_SITE_URL, so it has to be the address the tests browse.
        env: {
          KAIDO_URL: kaido.url,
          KAIDO_API_KEY: kaido.key,
          HONNE_SITE_URL: `http://localhost:${port}`,
          HONNE_AUTH_SECRET:
            process.env.HONNE_AUTH_SECRET ?? randomBytes(32).toString("hex"),
          HONNE_SMTP_HOST: process.env.HONNE_SMTP_HOST ?? "localhost",
          HONNE_SMTP_PORT: process.env.HONNE_SMTP_PORT ?? "1025",
          DATABASE_URL:
            process.env.DATABASE_URL ??
            "mysql://honne:honne@localhost:3306/honne",
        },
        timeout: 240_000,
      },
    ],
  }),
)
