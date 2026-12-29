import { defineConfig, devices } from "@playwright/test";

const url = "http://localhost:3100";

// Uses the installed Chrome, so no separate browser download is needed.
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  use: { baseURL: url },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], channel: "chrome" } },
    { name: "phone", use: { ...devices["Pixel 7"], channel: "chrome" } },
  ],
  webServer: {
    command: "pnpm build && pnpm start -p 3100",
    env: { TEST_GARMENTS: "1", LISTINGS_DIR: "e2e/listings" },
    url,
    timeout: 120_000,
    reuseExistingServer: false,
  },
});
