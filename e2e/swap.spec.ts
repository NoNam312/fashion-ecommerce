import { expect, test, type Page } from "@playwright/test";

const status = (page: Page) => page.getByRole("status");

async function open(page: Page) {
  await page.goto("/");
  await expect(page.locator("[data-stage]")).toHaveAttribute("data-stage", "live", { timeout: 20_000 });
  await page.getByText("Test clothes", { exact: true }).click();
}

test("starts dressed and swaps with the keyboard", async ({ page }) => {
  await open(page);
  await expect(status(page)).toContainText("Top: wearing Tribal long sleeve.");
  await expect(status(page)).toContainText("Bottom: wearing Faded baggy jeans.");
  await page.getByRole("radio", { name: "Tribal long sleeve" }).focus();
  await page.keyboard.press("ArrowLeft");
  await expect(status(page)).toContainText("Top: wearing Test tee.");
});

test("quick changes end on the last choice", async ({ page }) => {
  await open(page);
  for (const name of ["Shorts", "Faded baggy jeans", "None", "Shorts"]) {
    await page.getByRole("group", { name: "Bottom" }).getByText(name, { exact: true }).click();
  }
  await expect(status(page)).toContainText("Bottom: wearing Test shorts.");
});

test("a failed load says so and can be tried again", async ({ page }) => {
  await open(page);
  await page.route("**/test-shorts.glb", (route) => route.abort());
  await page.getByText("Shorts", { exact: true }).click();
  await expect(status(page)).toContainText("couldn't load Test shorts");

  await page.unroute("**/test-shorts.glb");
  await page.getByText("Faded baggy jeans", { exact: true }).click();
  await page.getByText("Shorts", { exact: true }).click();
  await expect(status(page)).toContainText("Bottom: wearing Test shorts.");
});

test("starts in studio light, and true colour can be chosen", async ({ page }) => {
  await open(page);
  await expect(page.getByRole("radio", { name: "Studio" })).toBeChecked();
  const canvas = page.locator("canvas");
  const before = await canvas.screenshot();
  await page.getByText("True colour", { exact: true }).click();
  await expect(page.getByRole("radio", { name: "True colour" })).toBeChecked();
  await page.waitForTimeout(300);
  expect((await canvas.screenshot()).equals(before)).toBe(false);
  await expect(page.locator("[data-stage]")).toHaveAttribute("data-stage", "live");
});

test("swaps a shirt for a hoodie and back, never both", async ({ page }) => {
  await open(page);
  const outer = page.getByRole("group", { name: "Outer" });
  await outer.getByText("Faded zip hoodie", { exact: true }).click();
  await expect(status(page)).toContainText("Outer: wearing Faded zip hoodie.");
  await expect(status(page)).toContainText("Top: nothing on.");
  await page.getByRole("group", { name: "Top" }).getByText("Tribal long sleeve", { exact: true }).click();
  await expect(status(page)).toContainText("Top: wearing Tribal long sleeve.");
  await expect(status(page)).toContainText("Outer: nothing on.");
});
