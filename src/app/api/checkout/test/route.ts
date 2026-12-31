import { readAddress } from "@/lib/address";
import { priceCart } from "@/lib/cart";
import { createOrder } from "@/lib/orders";
import { previewing } from "@/lib/preview";

/** Makes a test order without any payment. Gone in production, and switched off once Stripe is connected. */
export async function POST(request: Request) {
  if (!previewing || process.env.STRIPE_SECRET_KEY) return new Response(null, { status: 404 });
  const form = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const { email, attempt } = form ?? {};
  const no = (problem: string) => Response.json({ problem }, { status: 400 });
  if (typeof attempt !== "string" || !/^[0-9a-f-]{36}$/.test(attempt)) return no("Reload the page and try again.");
  if (typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) return no("Enter an email address.");
  const read = readAddress(form!);
  if ("problem" in read) return no(read.problem);
  const cart = await priceCart(form!.lines);
  if ("problem" in cart) return no(cart.problem);
  const stripeId = `no_payment_${attempt}`;
  await createOrder({ stripeId, test: true, email, address: read.address, ...cart });
  return Response.json({ url: `/thanks?order=${stripeId}` });
}
