import { expect, test, type Page } from "@playwright/test";

const live = (page: Page) => expect(page.locator("[data-stage]")).toHaveAttribute("data-stage", "live", { timeout: 20_000 });

test("a product page shows its facts, and keeps supplier details private", async ({ page, request }) => {
  const response = await page.goto("/p/suede-star-tee");
  expect(response!.status()).toBe(200);
  await expect(page).toHaveTitle("Suede star tee | Idle Season");
  await expect(page.getByRole("heading", { level: 1, name: "Suede star tee" })).toBeVisible();
  await expect(page.getByText("100% cotton")).toBeAttached();
  await expect(page.getByRole("list", { name: "Photos" }).getByRole("img")).toHaveCount(2);
  const html = await response!.text();
  for (const secret of ["supplier.test", "4321", "Private note"]) expect(html).not.toContain(secret);
  expect((await request.get("/api/listing-photo/suede-star-tee?photo=back")).status()).toBe(200);
  expect((await request.get("/api/listing-photo/suede-star-tee?photo=listing")).status()).toBe(404);
  expect((await request.get("/api/listing-photo/suede-star-tee?photo=constructor")).status()).toBe(404);
});

test("pieces that are not approved, or do not exist, have no page", async ({ request }) => {
  expect((await request.get("/p/waiting-jeans")).status()).toBe(404);
  expect((await request.get("/p/nothing")).status()).toBe(404);
});

test("choosing a size marks its measurements", async ({ page }) => {
  await page.goto("/p/suede-star-tee");
  const row = page.getByRole("row", { name: /^M/ });
  await expect(row).toContainText("104");
  await expect(row).not.toHaveAttribute("data-chosen");
  await page.getByRole("radio", { name: "M", exact: true }).check({ force: true });
  await expect(row).toHaveAttribute("data-chosen");
});

test("the character wears the piece in true colour, and is not reloaded between pages", async ({ page }) => {
  await page.goto("/");
  await live(page);
  await page.locator("canvas").evaluate((canvas) => (canvas.dataset.first = "yes"));
  await page.getByRole("link", { name: "Suede star tee", exact: true }).click();
  await expect(page).toHaveURL(/\/p\/suede-star-tee$/);
  await expect(page.locator("canvas")).toHaveAttribute("data-first", "yes");
  await expect(page.getByRole("button", { name: "Take off: Suede star tee" })).toBeVisible();
  await expect(page.getByRole("radio", { name: "True colour" })).toBeChecked();
  await expect(page.getByRole("heading", { name: "Finish the fit" })).toBeAttached();
  await page.getByRole("link", { name: "All pieces" }).click();
  await expect(page.getByRole("heading", { name: "The pieces" })).toBeInViewport();
  await expect(page.locator("canvas")).toHaveAttribute("data-first", "yes");
  await expect(page.getByRole("radio", { name: "True colour", includeHidden: true })).toBeChecked();
});

test("a product page works without 3D", async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await page.goto("/p/suede-star-tee");
  await expect(page.locator("[data-photos-only]")).toBeAttached();
  await expect(page.getByRole("list", { name: "Photos" }).getByRole("img").first()).toBeVisible();
  await expect(page.getByRole("button", { name: /Wear|Take off/ })).toHaveCount(0);
  await page.getByRole("radio", { name: "S", exact: true }).check({ force: true });
  await expect(page.getByRole("row", { name: /^S/ })).toHaveAttribute("data-chosen");
});

test("the character survives a visit to the cart", async ({ page }) => {
  await page.goto("/p/suede-star-tee");
  await live(page);
  await page.locator("canvas").evaluate((canvas) => (canvas.dataset.first = "yes"));
  await page.getByRole("link", { name: "Cart", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Cart" })).toBeVisible();
  // It must never shrink to nothing, even where it is out of sight: the body does not come back from that.
  expect(await page.locator("canvas").evaluate((canvas) => canvas.clientWidth * canvas.clientHeight)).toBeGreaterThan(0);
  await page.getByRole("link", { name: "All pieces" }).click();
  await expect(page.locator("canvas")).toHaveAttribute("data-first", "yes");
  await expect(page.locator("canvas")).toBeInViewport();
});
