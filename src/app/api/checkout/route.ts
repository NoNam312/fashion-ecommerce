import { priceCart } from "@/lib/cart";
import { previewing } from "@/lib/preview";
import { openCheckout, testStripe } from "@/lib/stripe";

/** Prices the cart and says where to pay: Stripe's test page, or our own stand-in when there is no Stripe key. */
export async function POST(request: Request) {
  if (!previewing) return new Response(null, { status: 404 });
  const body = (await request.json().catch(() => null)) as { lines?: unknown } | null;
  const cart = await priceCart(body?.lines);
  if ("problem" in cart) return Response.json(cart, { status: 400 });
  try {
    const stripe = testStripe();
    if (!stripe) return Response.json({ url: "/checkout/test" });
    const { url } = await openCheckout(stripe, cart.items, new URL(request.url).origin);
    return Response.json({ url });
  } catch (error) {
    console.error("Could not open the checkout.", error);
    return Response.json({ problem: "Checkout is not working right now. Nothing was charged." }, { status: 502 });
  }
}
