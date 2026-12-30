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
      each.currentTime = Number(each.effect!.getComputedTiming().delay) + 300;
      each.pause();
    }
    return letters.length;
  });
  expect(held).toBe(10);
  await page.getByRole("link", { name: "Pick the pieces" }).click();
  await expect(page.getByRole("heading", { name: "The pieces" })).toBeInViewport();
  await page.evaluate(() => document.getAnimations().forEach((each) => each.play()));
  await expect(page.locator("[data-stage]")).toHaveAttribute("data-stage", "live", { timeout: 20_000 });
  await page.waitForTimeout(2500);
  expect(await page.evaluate(() => (window as unknown as { shift: number }).shift)).toBeLessThan(0.01);
});

test("the graphics card prepares each material once, before the first frame", async ({ page }) => {
  await page.addInitScript(() => {
    const seen = { twice: 0, late: 0 };
    Object.assign(window, { seen });
    const sources = new WeakMap<WebGLShader, string>();
    const programs = new WeakMap<WebGLProgram, string>();
    const known = new Set<string>();
    const gl = WebGL2RenderingContext.prototype;
    const { shaderSource, attachShader, linkProgram } = gl;
    gl.shaderSource = function (shader, source) {
      sources.set(shader, source);
      shaderSource.call(this, shader, source);
    };
    gl.attachShader = function (program, shader) {
      programs.set(program, (programs.get(program) ?? "") + sources.get(shader));
      attachShader.call(this, program, shader);
    };
    gl.linkProgram = function (program) {
      const source = programs.get(program)!;
      if (known.has(source)) seen.twice++;
      known.add(source);
      // From here on the character is walking, and a pause would show.
      if (document.querySelector("[data-stage=live]")) seen.late++;
      linkProgram.call(this, program);
    };
  });
  await page.goto("/");
  await expect(page.locator("[data-stage]")).toHaveAttribute("data-stage", "live", { timeout: 20_000 });
  await page.waitForTimeout(1000);
  expect(await page.evaluate(() => (window as unknown as { seen: object }).seen)).toEqual({ twice: 0, late: 0 });
});

test("the name rises as the character walks in", async ({ page }) => {
  await page.addInitScript(() => {
    const look = () => {
      const letter = document.querySelector(".opening-letter")?.getAnimations()[0];
      if (letter && document.querySelector("[data-stage=live]")) {
        const since = Number(letter.currentTime) - Number(letter.effect!.getComputedTiming().delay);
        Object.assign(window, { since });
      } else requestAnimationFrame(look);
    };
    look();
  });
  await page.goto("/");
  // Hold the wait, so a slow machine does not run out of it.
  await page.evaluate(() => document.getAnimations().forEach((each) => (each as CSSAnimation).animationName === "letter-rise" && each.pause()));
  await page.waitForFunction(() => "since" in window, null, { timeout: 20_000 });
  expect(await page.evaluate(() => (window as unknown as { since: number }).since)).toBeGreaterThanOrEqual(0);
});
