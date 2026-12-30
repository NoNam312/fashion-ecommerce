// Saves the current 3D stage as the still image shown while loading or without WebGL.
// Run `pnpm dev`, then `pnpm poster` whenever the default look changes.
import { chromium } from "@playwright/test";

const url = process.argv[2] ?? "http://localhost:3000";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({ viewport: { width: 1400, height: 1000 }, deviceScaleFactor: 1.5, reducedMotion: "reduce" });
  await page.goto(url);
  const stage = page.locator("[data-stage=live]");
  await stage.waitFor({ timeout: 30_000 });
  // Pieces that are not on sale yet must not end up in the still image.
  await page.getByRole("button", { name: /^Take off/ }).first().waitFor({ state: "attached" });
  for (;;) {
    const worn = page.locator(".listing-wear[data-worn]");
    if ((await worn.count()) === 0) break;
    await worn.first().evaluate((button) => button.click());
  }
  await page.addStyleTag({
    content: `html, body { background: transparent !important; }
      body * { visibility: hidden; }
      nextjs-portal { display: none; }
      [data-stage] { position: fixed !important; inset: 0; width: 100vw !important; height: 100vh !important; }
      [data-figure] { inset: 0 !important; width: 100vw !important; height: 100vh !important; translate: none !important; }
      [data-stage] canvas { visibility: visible; }`,
  });
  // The camera only lines itself up again when the canvas changes size.
  await page.setViewportSize({ width: 1400, height: 999 });
  await page.waitForTimeout(500);
  await page.setViewportSize({ width: 1400, height: 1000 });
  await page.waitForTimeout(1000);
  await page.screenshot({ path: "public/fit-room-poster.png", omitBackground: true });
} finally {
  await browser.close();
}
