import { expect, test, type Page } from "@playwright/test";

const button = (page: Page, name: string) => page.getByRole("listitem").filter({ hasText: name }).getByRole("button");

async function open(page: Page) {
  await page.goto("/");
  await expect(page.locator("[data-stage]")).toHaveAttribute("data-stage", "live", { timeout: 20_000 });
}

test("starts dressed in the collection, and swaps with the keyboard, never two layers at once", async ({ page }) => {
  await open(page);
  const [jacket, tee] = [button(page, "Colour-block windbreaker"), button(page, "Suede star tee")];
  await expect(jacket).toHaveText("Take off");
  await tee.focus();
  await page.keyboard.press("Enter");
  await expect(tee).toHaveText("Take off");
  await expect(jacket).toHaveText("Wear");
  await jacket.focus();
  await page.keyboard.press("Enter");
  await expect(jacket).toHaveText("Take off");
  await expect(tee).toHaveText("Wear");
});

test("quick changes end on the last choice", async ({ page }) => {
  await open(page);
  const cargos = button(page, "Ripped camo cargos");
  await cargos.focus();
  // On, off and on again, faster than the model can load.
  for (let i = 0; i < 3; i++) await page.keyboard.press("Enter");
  await expect(cargos).toHaveText("Take off");
});

test("there are no test clothes to pick", async ({ page }) => {
  await open(page);
  await expect(page.getByText(/test clothes/i)).toHaveCount(0);
});

test("starts in true colour, and studio light can be chosen", async ({ page }) => {
  await open(page);
  await page.getByRole("link", { name: "Pick the pieces" }).click();
  await expect(page.getByRole("radio", { name: "True colour" })).toBeChecked();
  const canvas = page.locator("canvas");
  const before = await canvas.screenshot();
  await page.getByText("Studio", { exact: true }).click();
  await expect(page.getByRole("radio", { name: "Studio" })).toBeChecked();
  await page.waitForTimeout(300);
  expect((await canvas.screenshot()).equals(before)).toBe(false);
  await expect(page.locator("[data-stage]")).toHaveAttribute("data-stage", "live");
});
