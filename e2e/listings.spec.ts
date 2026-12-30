import { expect, test, type Page } from "@playwright/test";

const live = (page: Page) => expect(page.locator("[data-stage]")).toHaveAttribute("data-stage", "live", { timeout: 20_000 });
const card = (page: Page, name: string) => page.getByRole("listitem").filter({ hasText: name });

test("lists approved pieces only, and keeps supplier details private", async ({ page, request }) => {
  await page.goto("/");
  await expect(page.getByRole("listitem")).toHaveCount(4);
  await expect(card(page, "Photo-only hoodie")).toContainText("Photos only for now");
  await expect(page.getByText("Waiting jeans")).toHaveCount(0);
  const html = await (await request.get("/")).text();
  expect(html).not.toContain("supplier.test");
  expect(html).not.toContain("4321");
  expect((await request.get("/api/listing-photo/suede-star-tee")).status()).toBe(200);
  expect((await request.get("/api/listing-photo/waiting-jeans")).status()).toBe(404);
});

test("the character stays on screen and puts on the piece you choose", async ({ page, isMobile }) => {
  await page.goto("/");
  await live(page);
  const wear = card(page, "Suede star tee").getByRole("button");
  await page.getByRole("heading", { name: "The pieces" }).scrollIntoViewIfNeeded();
  await page.evaluate(() => scrollTo(0, innerHeight));
  await expect(page.locator("canvas")).toBeInViewport({ ratio: 0.99 });
  const photo = card(page, "Suede star tee").getByRole("img");
  await expect(wear).toHaveCSS("opacity", "0");
  if (isMobile) {
    // The first tap shows the button, even right where it is, and never puts the piece on by itself.
    const box = (await wear.boundingBox())!;
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await expect(wear).toHaveText("Wear");
  } else {
    await photo.hover();
  }
  await expect(wear).toHaveCSS("opacity", "1");
  await wear.click();
  await expect(wear).toHaveText("Take off");
  // Moving away, or tapping something else, hides it again, even straight after a click.
  const other = isMobile ? page.getByRole("heading", { name: "The pieces" }) : card(page, "Photo-only hoodie").getByRole("img");
  await (isMobile ? other.tap() : other.hover());
  await expect(wear).toHaveCSS("opacity", "0");
  await expect(card(page, "Photo-only hoodie").getByRole("button")).toHaveCount(0);
  await (isMobile ? photo.tap() : photo.hover());
  await wear.click();
  await expect(wear).toHaveText("Wear");
});

test("a laptop that says it has no mouse still hides the button until it is pointed at", async ({ browser, isMobile }) => {
  test.skip(isMobile);
  // Chrome then reports (hover: none) and (any-hover: none), as a touchscreen laptop can, yet a mouse still works.
  const page = await browser.newPage({ hasTouch: true, isMobile: true, viewport: { width: 1333, height: 740 } });
  await page.goto("/");
  await live(page);
  expect(await page.evaluate(() => matchMedia("(any-hover: hover)").matches)).toBe(false);
  const wear = card(page, "Suede star tee").getByRole("button");
  await page.getByRole("heading", { name: "The pieces" }).scrollIntoViewIfNeeded();
  await expect(wear).toHaveCSS("opacity", "0");
  await card(page, "Suede star tee").getByRole("img").hover();
  await expect(wear).toHaveCSS("opacity", "1");
  await page.getByRole("heading", { name: "The pieces" }).hover();
  await expect(wear).toHaveCSS("opacity", "0");
  await page.close();
});

test("a piece can be worn with the keyboard, and tried again if it fails", async ({ page }) => {
  await page.route("**/suede-star-tee.glb", (route) => route.abort());
  await page.goto("/");
  await live(page);
  const wear = card(page, "Suede star tee").getByRole("button");
  await wear.focus();
  await expect(wear).toHaveCSS("opacity", "1");
  await page.keyboard.press("Enter");
  await expect(wear).toHaveText("Try again");
  await page.unroute("**/suede-star-tee.glb");
  await page.keyboard.press("Enter");
  await expect(wear).toHaveText("Take off");
});

test("the pieces still show without 3D, with no Wear button", async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await page.goto("/");
  await expect(card(page, "Suede star tee").getByRole("img")).toBeVisible();
  await expect(page.getByRole("button", { name: /Wear/ })).toHaveCount(0);
});
