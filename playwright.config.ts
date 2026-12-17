import { randomBytes } from "node:crypto"

import { defineConfig } from "@playwright/test"
import { appPlaywrightConfig } from "@kaperkunde/config/playwright"

const port = 3100

export default defineConfig(
  appPlaywrightConfig({
    use: { baseURL: `http://localhost:${port}` },
    webServer: {
      command: `pnpm build && pnpm start -p ${port}`,
      url: `http://localhost:${port}/`,
      reuseExistingServer: !process.env.CI,
      // Links in emails use HONNE_SITE_URL, so it has to be the address the tests browse.
      env: {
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
  }),
)
