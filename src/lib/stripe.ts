import Stripe from "stripe";
import { readAddress, type Address } from "./address";
import type { OrderItem } from "./db/schema";
import { createOrder } from "./orders";

/** Stripe in test mode, or nothing if there is no key. Live keys are turned away until launch, so no real card can be charged. */
export function testStripe(): Stripe | undefined {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return undefined;
  if (!/^(sk|rk)_test_/.test(key)) throw new Error("STRIPE_SECRET_KEY must be a test key. The shop does not take real payments yet.");
  return new Stripe(key);
}

export function openCheckout(stripe: Stripe, items: OrderItem[], site: string) {
  return stripe.checkout.sessions.create({
    mode: "payment",
    line_items: items.map(({ name, size, colour, quantity, priceCents }) => ({
      quantity,
      price_data: {
        currency: "aud",
        unit_amount: priceCents,
        product_data: { name, description: [size, colour].filter(Boolean).join(", ") },
      },
    })),
    // Comes back with the payment, so the order is exactly what was priced here.
    metadata: Object.fromEntries(items.map((item, i) => [`item_${i}`, JSON.stringify(item)])),
    shipping_address_collection: { allowed_countries: ["AU"] },
    phone_number_collection: { enabled: true },
    custom_text: { submit: { message: "Your order ships from overseas, straight from the supplier." } },
    success_url: `${site}/thanks?order={CHECKOUT_SESSION_ID}`,
    cancel_url: `${site}/cart`,
  });
}

/** Turns a verified Stripe message into an order. Stripe repeats messages, which is fine: see `createOrder`. */
export async function handleEvent(event: Stripe.Event) {
  if (event.livemode) throw new Error("A live payment reached the test shop.");
  if (event.type !== "checkout.session.completed" && event.type !== "checkout.session.async_payment_succeeded") return;
  const session = event.data.object;
  if (session.payment_status !== "paid") return;
  const { metadata, customer_details: customer, collected_information: collected } = session;
  const to = collected?.shipping_details;
  const given = {
    name: to?.name ?? "",
    phone: customer?.phone ?? "",
    line1: to?.address.line1 ?? "",
    line2: to?.address.line2 ?? "",
    suburb: to?.address.city ?? "",
    state: (to?.address.state ?? "") as Address["state"],
    postcode: to?.address.postal_code ?? "",
  };
  // They have paid, so the order is kept whatever the address looks like. The owner sorts out any problem.
  const read = readAddress(given);
  const items = Object.keys(metadata ?? {})
    .filter((key) => key.startsWith("item_"))
    .map((key) => JSON.parse(metadata![key]!) as OrderItem);
  await createOrder({ stripeId: session.id, test: true, email: customer?.email ?? "", address: "address" in read ? read.address : given, items, totalCents: session.amount_total ?? 0, ...("problem" in read && { problem: `Fix the address. ${read.problem}` }) });
}
