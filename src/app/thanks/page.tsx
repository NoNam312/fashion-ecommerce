import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FinishCart } from "@/components/FinishCart";
import { PlainPage } from "@/components/PlainPage";
import { BRAND } from "@/lib/brand";
import { DELIVERY } from "@/lib/delivery";
import { findOrder } from "@/lib/orders";
import { previewing } from "@/lib/preview";
import { money } from "@/lib/pricing";

export const metadata: Metadata = { title: `Order | ${BRAND}` };

/** Anyone with the link can open this, so it leaves out the name, address and email. */
export default async function ThanksPage({ searchParams }: { searchParams: Promise<{ order?: string | string[] }> }) {
  const { order: id } = await searchParams;
  if (!previewing || typeof id !== "string") notFound();
  const order = await findOrder(id);
  if (!order) {
    // Stripe sends the shopper back at once, and tells us about the payment a moment later. A made-up link looks the same.
    if (!id.startsWith("cs_test_")) notFound();
    return (
      <PlainPage title="Nearly there">
        <FinishCart order={id} />
        <p className="mt-6">We are waiting for Stripe to confirm the payment. Reload this page in a moment.</p>
      </PlainPage>
    );
  }
  return (
    <PlainPage title="Test order placed">
      <FinishCart order={id} />
      <p className="mt-4">This was a test. No money was taken and nothing will be sent.</p>
      <ul aria-label="Your order" className="mt-8">
        {order.items.map(({ slug, name, size, colour, quantity, priceCents }) => (
          <li key={`${slug}/${size}/${colour}`} className="flex justify-between gap-6 border-b border-line/45 py-3">
            <span>
              {quantity} × {name}, {[size, colour].filter(Boolean).join(", ")}
            </span>
            <span className="tabular-nums">{money(priceCents * quantity)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-4 flex justify-between text-lg">
        <span>Total</span>
        <strong className="font-medium tabular-nums">{money(order.totalCents)}</strong>
      </p>
      <p className="mt-6 text-ink-muted">{DELIVERY}</p>
      <Link href="/#pieces" className="quiet-link mt-8 inline-block">
        Back to the pieces
      </Link>
    </PlainPage>
  );
}
