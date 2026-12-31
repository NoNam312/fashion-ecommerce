import type Stripe from "stripe";
import { previewing } from "@/lib/preview";
import { handleEvent, testStripe } from "@/lib/stripe";

/** Where Stripe tells us about payments. Only messages signed with our own secret count. */
export async function POST(request: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const stripe = previewing && secret ? testStripe() : undefined;
  if (!stripe || !secret) return new Response(null, { status: 404 });
  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(await request.text(), request.headers.get("stripe-signature") ?? "", secret);
  } catch {
    return new Response("Not signed by Stripe.", { status: 400 });
  }
  try {
    await handleEvent(event);
  } catch (error) {
    // Stripe tries again later, so a paid order is not lost.
    console.error(`Could not handle Stripe event ${event.id}.`, error);
    return new Response(null, { status: 500 });
  }
  return Response.json({ received: true });
}
