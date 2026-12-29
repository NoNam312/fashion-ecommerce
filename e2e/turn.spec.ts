import { expect, test, type Page } from "@playwright/test";

const grip = (page: Page) => page.getByRole("slider", { name: "Turn the character" });

async function open(page: Page) {
  await page.goto("/");
  await expect(page.locator("[data-stage]")).toHaveAttribute("data-stage", "live", { timeout: 20_000 });
}

for (const reducedMotion of ["no-preference", "reduce"] as const) {
  test(`dragging turns the character round (reduced motion: ${reducedMotion})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    await open(page);
    await expect(grip(page)).toHaveAttribute("aria-valuetext", "Showing the front");
    const box = (await grip(page).boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height * 0.6];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - box.height * 0.45, y, { steps: 12 });
    await page.mouse.up();
    await expect(grip(page)).toHaveAttribute("aria-valuetext", "Showing the back");
  });
}

test("the arrow keys turn the character, and it follows to the pieces", async ({ page }) => {
  await open(page);
  await grip(page).focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowRight");
  await expect(grip(page)).toHaveAttribute("aria-valuenow", "90");
  await page.evaluate(() => scrollTo(0, innerHeight * 1.2));
  await expect(grip(page)).toBeInViewport();
});

test("a phone can still scroll from the character", async ({ page }) => {
  await open(page);
  await expect(grip(page)).toHaveCSS("touch-action", "pan-y");
});
