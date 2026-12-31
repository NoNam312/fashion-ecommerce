import { expect, test, type Page } from "@playwright/test";

/** Buying must never depend on the character, so every test here runs without it. */
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
});

async function addTee(page: Page) {
  await page.goto("/p/suede-star-tee");
  await page.getByRole("radio", { name: "M", exact: true }).check({ force: true });
  await page.getByRole("radio", { name: "grey" }).check({ force: true });
  await page.getByRole("button", { name: "Add to cart" }).click();
}

test("a shopper can buy, and the owner can send the order in practice", async ({ page }, info) => {
  const buyer = `Test ${info.project.name}`;
  await page.goto("/p/suede-star-tee");
  await page.getByRole("button", { name: "Add to cart" }).click();
  await expect(page.getByText("Choose a colour first.")).toBeVisible();
  await addTee(page);
  await expect(page.getByRole("link", { name: "Cart (1)" })).toBeVisible();
  await page.getByRole("link", { name: "View cart" }).click();

  await page.getByRole("combobox", { name: "How many: Suede star tee" }).selectOption("2");
  await expect(page.getByText("$110")).toHaveCount(2);
  await page.reload();
  await expect(page.getByRole("combobox")).toHaveValue("2");
  await expect(page.getByText(/Ships from overseas/)).toBeVisible();
  await page.getByRole("button", { name: "Test checkout" }).click();

  await expect(page).toHaveURL(/\/checkout\/test$/);
  await expect(page.getByText(/Ships from overseas/)).toBeVisible();
  await page.getByLabel("Email").fill("test@example.com");
  await page.getByLabel("First and last name").fill(buyer);
  await page.getByLabel("Phone").fill("12");
  await page.getByLabel("Street address").fill("1 Test St");
  await page.getByLabel("Suburb").fill("Carlton");
  await page.getByLabel("Postcode").fill("3053");
  await page.getByLabel("State or territory").selectOption("VIC");
  await page.getByRole("button", { name: "Pretend to pay $110" }).click();
  await expect(page.getByText(/Enter an Australian phone number/)).toBeVisible();
  await page.getByLabel("Phone").fill("0412 345 678");
  await page.getByRole("button", { name: "Pretend to pay $110" }).click();

  await expect(page.getByRole("heading", { name: "Test order placed" })).toBeVisible();
  await expect(page.getByText("2 × Suede star tee, M, grey")).toBeVisible();
  await expect(page.getByText("1 Test St")).toHaveCount(0);
  await page.goto("/cart");
  await expect(page.getByText("Your cart is empty.")).toBeVisible();

  await page.goto("/orders-admin");
  const order = page.getByRole("list", { name: "Orders" }).locator("> li").filter({ hasText: buyer }).first();
  await order.getByRole("button", { name: "Practise sending to AliExpress" }).click();
  await expect(order.getByText(/AliExpress order PRACTICE-/)).toBeVisible();
  await order.getByText("What would have been sent").click();
  await expect(order.locator("pre")).toContainText('"product_count": 2');
  await order.getByRole("button", { name: "Check tracking" }).click();
  await expect(order.getByText("On its way")).toBeVisible();
});

test("prices come from the server, and supplier details stay there", async ({ page, request }) => {
  const line = { slug: "suede-star-tee", size: "M", colour: "grey", quantity: 1, priceCents: 1 };
  const buy = (changes: object, attempt = crypto.randomUUID()) =>
    request.post("/api/checkout/test", {
      data: { attempt, email: "a@example.com", name: "Price Check", phone: "0412345678", line1: "1 Test St", suburb: "Carlton", state: "VIC", postcode: "3053", lines: [{ ...line, ...changes }] },
    });
  const bought = await buy({});
  await page.goto(((await bought.json()) as { url: string }).url);
  await expect(page.getByText("$55")).toHaveCount(2);
  expect((await buy({ size: "XXL" })).status()).toBe(400);
  expect((await buy({}, "nonsense")).status()).toBe(400);
  expect((await request.post("/api/checkout", { data: "x" })).status()).toBe(400);
  for (const url of ["/cart", "/checkout/test", "/"]) {
    const html = await (await request.get(url)).text();
    for (const secret of ["supplier.test", "4321", "1005000000000001"]) expect(html).not.toContain(secret);
  }
});

test("orders open only on this computer", async ({ request }) => {
  expect((await request.get("/orders-admin", { headers: { host: "shop.example.com" } })).status()).toBe(404);
  expect((await request.get("/thanks?order=made-up")).status()).toBe(404);
});
