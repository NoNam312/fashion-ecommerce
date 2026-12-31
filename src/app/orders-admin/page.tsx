import type { Metadata } from "next";
import { ActionButton } from "@/components/ActionButton";
import { PlainPage } from "@/components/PlainPage";
import { BRAND } from "@/lib/brand";
import { listOrders } from "@/lib/orders";
import { ownerOnly } from "@/lib/owner";
import { money } from "@/lib/pricing";
import { send, track } from "./actions";

export const metadata: Metadata = { title: `Orders | ${BRAND}` };

const STATUS = {
  paid: "Waiting for you to send it",
  ordered: "Ordered from AliExpress",
  shipped: "On its way",
  delivered: "Delivered",
  cancelled: "Cancelled",
  refunded: "Refunded",
};
const when = new Intl.DateTimeFormat("en-AU", { dateStyle: "medium", timeStyle: "short" });

/** Where the owner approves each order before it goes to AliExpress. */
export default async function OrdersPage() {
  await ownerOnly();
  const orders = await listOrders();

  return (
    <PlainPage title="Orders">
      <p className="mt-4 max-w-md text-ink-muted">Test mode. Sending is practice only: you see what AliExpress would get, but no order is placed.</p>
      {orders.length === 0 && <p className="mt-8">No orders yet.</p>}
      <ul aria-label="Orders" className="mt-8">
        {orders.map(({ id, test, status, address, email, items, totalCents, problem, sendingAt, createdAt, shipments }) => (
          <li key={id} className="border-t border-line/45 py-8">
            <h2 className="flex justify-between gap-6 text-base font-medium">
              <span>
                {address.name}, {money(totalCents)}
              </span>
              <span>{status === "paid" && sendingAt ? "Check AliExpress" : test && status === "ordered" ? "Practice order sent" : STATUS[status]}</span>
            </h2>
            <p className="text-ink-muted">
              {when.format(createdAt)}
              {test && ", test order"}
            </p>
            <ul className="mt-4">
              {items.map(({ slug, name, size, colour, quantity }) => (
                <li key={`${slug}/${size}/${colour}`}>
                  {quantity} × {name}, {[size, colour].filter(Boolean).join(", ")}
                </li>
              ))}
            </ul>
            <p className="mt-4 text-ink-muted">
              {[address.line1, address.line2, `${address.suburb} ${address.state} ${address.postcode}`, address.phone, email].filter(Boolean).join(", ")}
            </p>
            {problem && <p className="mt-4 font-medium">{problem}</p>}
            {status === "paid" && !sendingAt && (
              <form action={send} className="mt-5">
                <input type="hidden" name="id" value={id} />
                <ActionButton busy="Sending">{test ? "Practise sending to AliExpress" : "Send to AliExpress"}</ActionButton>
              </form>
            )}
            {shipments.map((parcel) => (
              <div key={parcel.id} className="mt-5">
                <p>AliExpress order {parcel.supplierOrderId}</p>
                {parcel.tracking && (
                  <p>
                    {parcel.carrier}, tracking {parcel.tracking}
                  </p>
                )}
                <details className="mt-2">
                  <summary className="quiet-link cursor-pointer">{test ? "What would have been sent" : "What was sent"}</summary>
                  {test && <p className="mt-3 text-ink-muted">&quot;sku_attr&quot; (the size and colour) and the delivery service stay empty until AliExpress is linked.</p>}
                  <pre className="mt-3 overflow-x-auto border border-line/45 p-4 text-xs">{JSON.stringify(parcel.request, null, 2)}</pre>
                </details>
              </div>
            ))}
            {(status === "ordered" || status === "shipped") && (
              <form action={track} className="mt-5">
                <input type="hidden" name="id" value={id} />
                <ActionButton busy="Checking">Check tracking</ActionButton>
              </form>
            )}
          </li>
        ))}
      </ul>
    </PlainPage>
  );
}
