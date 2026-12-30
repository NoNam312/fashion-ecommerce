import { expect, test, type Page } from "@playwright/test";

declare global {
  interface Window {
    draws: number;
  }
}

/** Counts draw calls, which only happen while the scene is rendering. */
async function open(page: Page) {
  await page.addInitScript(() => {
    window.draws = 0;
    const draw = WebGL2RenderingContext.prototype.drawElements;
    WebGL2RenderingContext.prototype.drawElements = function (...args) {
      window.draws++;
      return draw.apply(this, args);
    };
  });
  await page.goto("/");
  await expect(page.locator("[data-stage]")).toHaveAttribute("data-stage", "live", { timeout: 20_000 });
}

const drawsIn = (page: Page, ms: number) =>
  page.evaluate(async (wait) => {
    const before = window.draws;
    await new Promise((done) => setTimeout(done, wait));
    return window.draws - before;
  }, ms);

for (const reducedMotion of ["no-preference", "reduce"] as const) {
  test(`the figure keeps moving (reduced motion: ${reducedMotion})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    await open(page);
    // Let the entrance finish, so this only sees the idle.
    await page.waitForTimeout(2600);
    const canvas = page.locator("canvas");
    const first = await canvas.screenshot();
    await page.waitForTimeout(1200);
    expect((await canvas.screenshot()).equals(first)).toBe(false);
  });
}

// Starting is polled, because a busy computer can take over half a second to draw. Stopping is not.
test("rendering stops off screen and starts again", async ({ page }) => {
  await open(page);
  await expect.poll(() => drawsIn(page, 500)).toBeGreaterThan(0);

  const stage = page.locator("[data-stage]");
  await stage.evaluate((el) => (el.style.transform = "translateY(300vh)"));
  await page.waitForTimeout(400);
  expect(await drawsIn(page, 500)).toBe(0);

  await stage.evaluate((el) => (el.style.transform = ""));
  await page.waitForTimeout(400);
  await expect.poll(() => drawsIn(page, 500)).toBeGreaterThan(0);
});
