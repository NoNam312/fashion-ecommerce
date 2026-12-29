import { expect, test, type Page } from "@playwright/test";

const live = (page: Page) => expect(page.locator("[data-stage]")).toHaveAttribute("data-stage", "live", { timeout: 20_000 });
const card = (page: Page, name: string) => page.getByRole("listitem").filter({ hasText: name });

test("lists approved pieces only, and keeps supplier details private", async ({ page, request }) => {
  await page.goto("/");
  await expect(page.getByRole("listitem")).toHaveCount(2);
  await expect(card(page, "Photo-only hoodie")).toContainText("Photos only for now");
  await expect(page.getByText("Waiting jeans")).toHaveCount(0);
  const html = await (await request.get("/")).text();
  expect(html).not.toContain("supplier.test");
  expect(html).not.toContain("4321");
  expect((await request.get("/api/listing-photo/test-tee")).status()).toBe(200);
  expect((await request.get("/api/listing-photo/waiting-jeans")).status()).toBe(404);
});

test("the character stays on screen and puts on the piece you choose", async ({ page, isMobile }) => {
  await page.goto("/");
  await live(page);
  const wear = card(page, "Test tee").getByRole("button");
  await page.getByRole("heading", { name: "The pieces" }).scrollIntoViewIfNeeded();
  await page.evaluate(() => scrollTo(0, innerHeight));
  await expect(page.locator("canvas")).toBeInViewport({ ratio: 0.99 });
  if (!isMobile) {
    await expect(wear).toHaveCSS("opacity", "0");
    await card(page, "Test tee").hover();
  }
  await expect(wear).toHaveCSS("opacity", "1");
  await wear.click();
  await expect(wear).toHaveText("Take off");
  if (!isMobile) {
    // Moving away hides it again, even straight after a click.
    await card(page, "Photo-only hoodie").hover();
    await expect(wear).toHaveCSS("opacity", "0");
  }
  await expect(card(page, "Photo-only hoodie").getByRole("button")).toHaveCount(0);
  await wear.click();
  await expect(wear).toHaveText("Wear");
});

test("a piece can be worn with the keyboard, and tried again if it fails", async ({ page }) => {
  await page.route("**/test-tee.glb", (route) => route.abort());
  await page.goto("/");
  await live(page);
  const wear = card(page, "Test tee").getByRole("button");
  await wear.focus();
  await expect(wear).toHaveCSS("opacity", "1");
  await page.keyboard.press("Enter");
  await expect(wear).toHaveText("Try again");
  await page.unroute("**/test-tee.glb");
  await page.keyboard.press("Enter");
  await expect(wear).toHaveText("Take off");
});

test("the pieces still show without 3D, with no Wear button", async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await page.goto("/");
  await expect(card(page, "Test tee").getByRole("img")).toBeVisible();
  await expect(page.getByRole("button", { name: /Wear/ })).toHaveCount(0);
});
