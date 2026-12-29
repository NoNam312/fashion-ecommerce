import { expect, test } from "@playwright/test";

test("home page loads cleanly and fits the screen", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });

  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Idle Season" })).toBeInViewport({ ratio: 1 });
  await expect(page).toHaveTitle("Idle Season");

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

for (const [width, height] of [[375, 667], [768, 1024], [1280, 800], [1920, 1080]] as const) {
  test(`the name and the whole figure fit at ${width} x ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeInViewport({ ratio: 1 });
    const figure = (await page.locator("[data-figure]").boundingBox())!;
    // The figure fills about the middle fifth of the still image.
    const middle = figure.x + figure.width / 2;
    expect(middle + figure.width * 0.1).toBeLessThanOrEqual(width);
    expect(figure.y).toBeGreaterThanOrEqual(-1);
    expect(figure.y + figure.height).toBeLessThanOrEqual(height + 1);
  });
}

test("the name and character show without JavaScript", async ({ browser }) => {
  const page = await browser.newPage({ javaScriptEnabled: false });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Idle Season" })).toBeVisible();
  await expect(page.locator("[data-figure] img")).toHaveCSS("opacity", "1", { timeout: 4000 });
  await page.close();
});

test("reduced motion skips the entrance", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.locator(".opening-letter").first()).toHaveCSS("animation-name", "none");
  await expect(page.locator("[data-figure] img")).toHaveCSS("animation-name", "none");
});

test("the entrance never shifts the layout or blocks the page", async ({ page }) => {
  await page.addInitScript(() => {
    const seen = window as unknown as { shift: number };
    seen.shift = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) seen.shift += (entry as unknown as { value: number }).value;
    }).observe({ type: "layout-shift", buffered: true });
  });
  await page.goto("/");
  // Hold the entrance part way through, so the click lands during it on any machine.
  const held = await page.evaluate(() => {
    const letters = document.getAnimations().filter((each) => (each as CSSAnimation).animationName === "letter-rise");
    for (const each of letters) {
      each.currentTime = 400;
      each.pause();
    }
    return letters.length;
  });
  expect(held).toBe(10);
  await page.getByText("Test clothes", { exact: true }).click();
  await expect(page.getByRole("radio", { name: "Studio" })).toBeVisible();
  await page.evaluate(() => document.getAnimations().forEach((each) => each.play()));
  await expect(page.locator("[data-stage]")).toHaveAttribute("data-stage", "live", { timeout: 20_000 });
  await page.waitForTimeout(2500);
  expect(await page.evaluate(() => (window as unknown as { shift: number }).shift)).toBeLessThan(0.01);
});
