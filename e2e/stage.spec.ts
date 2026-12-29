import { expect, test, type Page } from "@playwright/test";

const stage = (page: Page) => page.getByRole("img", { name: /biker helmet/i });

test.describe("with WebGL", () => {
  test("the live figure replaces the still image", async ({ page }) => {
    await page.goto("/");
    await expect(stage(page)).toHaveAttribute("data-stage", "live", { timeout: 20_000 });
    await expect(page.locator("canvas")).toBeVisible();
  });

  test("the still image returns if the graphics context is lost", async ({ page }) => {
    await page.goto("/");
    await expect(stage(page)).toHaveAttribute("data-stage", "live", { timeout: 20_000 });
    await page.locator("canvas").evaluate((canvas: HTMLCanvasElement) =>
      canvas.getContext("webgl2")!.getExtension("WEBGL_lose_context")!.loseContext(),
    );
    await expect(stage(page)).toHaveAttribute("data-stage", "poster");
    await expect(page.locator("[data-stage] img")).toBeVisible();
  });
});

test("without WebGL the still image shows and no canvas is created", async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      if (type.startsWith("webgl")) return null;
      return Reflect.apply(original, this, [type, ...rest]);
    } as typeof original;
  });
  await page.goto("/", { waitUntil: "networkidle" });

  const image = page.locator("[data-stage] img");
  await expect(image).toBeVisible();
  expect(await image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(100);
  await expect(stage(page)).toHaveAttribute("data-stage", "poster");
  await expect(page.locator("canvas")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});
