import { defineConfig, devices } from "@playwright/test";

const url = "http://localhost:3100";

// Uses the installed Chrome, so no separate browser download is needed.
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  // Each one draws the character without a graphics card. More at once and they slow each other past the time limits.
  workers: 3,
  use: { baseURL: url },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], channel: "chrome" } },
    { name: "phone", use: { ...devices["Pixel 7"], channel: "chrome" } },
  ],
  webServer: {
    command: "pnpm build && pnpm start -p 3100",
    env: { TEST_GARMENTS: "1", LISTINGS_DIR: "e2e/listings", DATABASE_DIR: "memory", STRIPE_SECRET_KEY: "", STRIPE_WEBHOOK_SECRET: "" },
    url,
    timeout: 120_000,
    reuseExistingServer: false,
  },
});
