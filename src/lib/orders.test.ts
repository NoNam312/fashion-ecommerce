import Stripe from "stripe";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { readAddress } from "./address";
import { POST } from "@/app/api/stripe/webhook/route";
import { priceCart } from "./cart";
import { createOrder, findOrder, listOrders, sendOrder, updateTracking } from "./orders";
import { priceOf } from "./pricing";
import { handleEvent, testStripe } from "./stripe";
import * as suppliers from "./supplier";
import { practice } from "./supplier";
import { Refused, type Supplier } from "./supplier/types";

const line = { slug: "suede-star-tee", size: "M", colour: "grey", quantity: 2 };
const address = { name: "Test Person", phone: "0412345678", line1: "1 Test St", line2: "", suburb: "Carlton", state: "VIC", postcode: "3053" } as const;
const item = { slug: "suede-star-tee", name: "Suede star tee", size: "M", colour: "grey", quantity: 1, priceCents: 5500 };
const buy = async (stripeId: string, more = {}) => {
  await createOrder({ stripeId, test: true, email: "test@example.com", address, items: [item], totalCents: 5500, ...more });
  return (await findOrder(stripeId))!;
};
const shown = async (id: string) => (await listOrders()).find((order) => order.id === id)!;

beforeAll(() => {
  vi.stubEnv("LISTINGS_DIR", "e2e/listings");
  vi.stubEnv("DATABASE_DIR", "memory");
});
afterEach(() => vi.restoreAllMocks());

describe("prices and carts", () => {
  it("adds 20% to what we pay, up to a price ending in 5 or 9", () => {
    expect(priceOf({ costCents: 4969, shippingCents: 712 })).toBe(6900);
    expect(priceOf({ costCents: 5000 })).toBe(6500);
    expect(priceOf({ costCents: 7899, shippingCents: 914 })).toBe(10900);
    for (let costCents = 500; costCents < 20000; costCents += 37) expect(priceOf({ costCents })).toBeGreaterThanOrEqual(costCents * 1.2);
    expect(priceOf({ priceCents: 8900, costCents: 5000 })).toBe(8900);
    expect(priceOf({ costCents: null })).toBeUndefined();
  });

  it("prices the cart itself, whatever the browser claims", async () => {
    expect(await priceCart([{ ...line, priceCents: 1 }])).toEqual({ items: [{ ...item, quantity: 2 }], totalCents: 11000 });
  });

  it.each([
    ["nothing", []],
    ["not a list", "x"],
    ["an unknown piece", [{ ...line, slug: "nope" }]],
    ["an unapproved piece", [{ ...line, slug: "waiting-jeans" }]],
    ["an unknown size", [{ ...line, size: "XXL" }]],
    ["no colour", [{ ...line, colour: "" }]],
    ["none of it", [{ ...line, quantity: 0 }]],
    ["part of one", [{ ...line, quantity: 1.5 }]],
    ["far too many", [{ ...line, quantity: 500 }]],
    ["an empty row", [null]],
  ])("turns away %s", async (_what, lines) => {
    expect(await priceCart(lines)).toHaveProperty("problem");
  });

  it("tidies addresses and turns away ones the supplier would not take", () => {
    expect(readAddress({ ...address, phone: "+61 412 345 678", state: "victoria" })).toEqual({ address });
    for (const wrong of [{ name: "Test" }, { phone: "12" }, { line1: " " }, { suburb: "" }, { state: "ZZ" }, { postcode: "30" }]) {
      expect(readAddress({ ...address, ...wrong })).toHaveProperty("problem");
    }
  });
});

describe("orders", () => {
  // Starting the database takes a few seconds on a busy computer, so it does not count against the first test.
  beforeAll(async () => void (await listOrders()), 60_000);

  it("makes one order however often a payment is reported", async () => {
    await Promise.all([buy("twice"), buy("twice")]);
    expect((await listOrders()).filter(({ stripeId }) => stripeId === "twice")).toHaveLength(1);
  });

  it("practises a test order from start to finish without contacting anyone", async () => {
    const network = vi.spyOn(globalThis, "fetch");
    const { id } = await buy("practice");
    await sendOrder(id);
    const sent = await shown(id);
    expect(sent).toMatchObject({ status: "ordered", problem: null, shipments: [{ supplierOrderId: `PRACTICE-${id}`, status: "waiting" }] });
    expect(JSON.stringify(sent.shipments[0]!.request)).toContain("1005000000000001");
    await updateTracking(id);
    expect(await shown(id)).toMatchObject({ status: "shipped", shipments: [{ status: "shipped" }] });
    expect(network).not.toHaveBeenCalled();
  });

  it("never sends a test order for real, even when AliExpress is linked", async () => {
    for (const name of ["ALIEXPRESS_APP_KEY", "ALIEXPRESS_APP_SECRET", "ALIEXPRESS_ACCESS_TOKEN"]) vi.stubEnv(name, "x");
    const network = vi.spyOn(globalThis, "fetch");
    const placed = await suppliers.supplierFor({ test: true }).placeOrder({ reference: "r", address, items: [] });
    expect(placed.orderIds).toEqual(["PRACTICE-r"]);
    expect(network).not.toHaveBeenCalled();
    for (const name of ["ALIEXPRESS_APP_KEY", "ALIEXPRESS_APP_SECRET", "ALIEXPRESS_ACCESS_TOKEN"]) vi.stubEnv(name, "");
  });

  /** A supplier that behaves, apart from what each test changes. */
  const pretend = (changes: Partial<Supplier>) => {
    const placeOrder = vi.fn(async () => ({ orderIds: [crypto.randomUUID()], request: {} }));
    const stock = { skuAttr: "a", stock: 5, costCents: 4000, shippingCents: 500, service: "STD" };
    const supplier: Supplier = { ...practice({ getProduct: vi.fn(), getStock: async () => stock }), placeOrder, ...changes };
    vi.spyOn(suppliers, "supplierFor").mockReturnValue(supplier);
    return { supplier, placeOrder, stock };
  };

  it("sends an order once, even when asked twice at the same moment", async () => {
    const { placeOrder } = pretend({});
    const { id } = await buy("race");
    await Promise.all([sendOrder(id), sendOrder(id)]);
    await sendOrder(id);
    expect(placeOrder).toHaveBeenCalledTimes(1);
  });

  it("will not order at a loss, or what is out of stock, and can try again later", async () => {
    const { stock, placeOrder } = pretend({});
    const { id } = await buy("loss");
    pretend({ placeOrder, getStock: async () => ({ ...stock, costCents: 5100 }) });
    await sendOrder(id);
    expect(await shown(id)).toMatchObject({ status: "paid", problem: expect.stringContaining("lose money"), sendingAt: null });
    pretend({ placeOrder, getStock: async () => ({ ...stock, stock: 0 }) });
    await sendOrder(id);
    expect((await shown(id)).problem).toContain("out of stock");
    expect(placeOrder).not.toHaveBeenCalled();
    pretend({ placeOrder });
    await sendOrder(id);
    expect(await shown(id)).toMatchObject({ status: "ordered", problem: null });
  });

  it("allows another try after a clear no, but not when the order may have gone through", async () => {
    const no = pretend({ placeOrder: vi.fn().mockRejectedValue(new Refused("Please enter a city")) });
    const refused = await buy("refused");
    await sendOrder(refused.id);
    await sendOrder(refused.id);
    expect(no.supplier.placeOrder).toHaveBeenCalledTimes(2);
    const lost = pretend({ placeOrder: vi.fn().mockRejectedValue(new Error("timed out")) });
    const unsure = await buy("unsure");
    await sendOrder(unsure.id);
    await sendOrder(unsure.id);
    expect(lost.supplier.placeOrder).toHaveBeenCalledTimes(1);
    expect((await shown(unsure.id)).problem).toContain("may have gone through");
  });
});

describe("Stripe", () => {
  const event = (changes = {}, livemode = false) =>
    ({
      type: "checkout.session.completed",
      livemode,
      data: {
        object: {
          id: "cs_test_1",
          payment_status: "paid",
          amount_total: 5500,
          metadata: { item_0: JSON.stringify(item) },
          customer_details: { email: "test@example.com", phone: "+61412345678" },
          collected_information: { shipping_details: { name: "Test Person", address: { line1: "1 Test St", line2: null, city: "Carlton", state: "VIC", postal_code: "3053" } } },
          ...changes,
        },
      },
    }) as unknown as Stripe.Event;

  it("turns away live keys and live payments", async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_live_x");
    expect(testStripe).toThrow("test key");
    vi.stubEnv("STRIPE_SECRET_KEY", "");
    expect(testStripe()).toBeUndefined();
    await expect(handleEvent(event({ id: "cs_live" }, true))).rejects.toThrow("live payment");
    expect(await findOrder("cs_live")).toBeUndefined();
  });

  it("makes a test order from a paid checkout, and nothing from an unpaid one", async () => {
    await handleEvent(event());
    expect(await findOrder("cs_test_1")).toMatchObject({ test: true, status: "paid", totalCents: 5500, items: [item], address });
    await handleEvent(event({ id: "cs_unpaid", payment_status: "unpaid" }));
    expect(await findOrder("cs_unpaid")).toBeUndefined();
  });

  it("listens only to messages signed with our secret", async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_x");
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "whsec_test");
    const body = JSON.stringify({ ...event({ id: "cs_signed" }), id: "evt_1", object: "event" });
    const tell = (signature: string) => POST(new Request("http://localhost/api/stripe/webhook", { method: "POST", body, headers: { "stripe-signature": signature } }));
    expect((await tell("t=1,v1=forged")).status).toBe(400);
    expect(await findOrder("cs_signed")).toBeUndefined();
    const signature = Stripe.webhooks.generateTestHeaderString({ payload: body, secret: "whsec_test" });
    expect((await tell(signature)).status).toBe(200);
    expect((await tell(signature)).status).toBe(200);
    expect((await listOrders()).filter(({ stripeId }) => stripeId === "cs_signed")).toHaveLength(1);
    vi.stubEnv("STRIPE_SECRET_KEY", "");
  });

  it("keeps a paid order whose address needs fixing, and does not send it", async () => {
    await handleEvent(event({ id: "cs_phone", customer_details: { email: "test@example.com", phone: "+1 555" } }));
    const order = (await findOrder("cs_phone"))!;
    expect(order.problem).toContain("phone");
    await sendOrder(order.id);
    expect(await shown(order.id)).toMatchObject({ status: "paid", problem: expect.stringContaining("address needs fixing"), shipments: [] });
  });
});
