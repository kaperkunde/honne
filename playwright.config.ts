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
      timeout: 240_000,
    },
  }),
)
