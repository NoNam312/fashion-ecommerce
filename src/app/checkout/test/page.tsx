import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PlainPage } from "@/components/PlainPage";
import { TestCheckout } from "@/components/TestCheckout";
import { BRAND } from "@/lib/brand";
import { readListings } from "@/lib/listings";
import { previewing } from "@/lib/preview";

export const metadata: Metadata = { title: `Test checkout | ${BRAND}` };

/** Stands in for Stripe's payment page until there is a test key. */
export default async function TestCheckoutPage() {
  if (!previewing) notFound();
  return (
    <PlainPage title="Test checkout">
      <p className="mt-4 max-w-md">This stands in for the real payment page. It never asks for a card, and no money is taken.</p>
      <TestCheckout pieces={await readListings()} />
    </PlainPage>
  );
}
