import { and, desc, eq, isNull } from "drizzle-orm";
import { readAddress } from "./address";
import { database } from "./db";
import { orders, shipments, type Order } from "./db/schema";
import { readSource } from "./listings";
import { money } from "./pricing";
import { supplierFor } from "./supplier";
import { Refused, type Supplier } from "./supplier/types";

type NewOrder = Pick<Order, "stripeId" | "test" | "email" | "address" | "items" | "totalCents"> & { problem?: string };

/** Records a paid order. Safe to call twice for the same payment: the second does nothing. */
export async function createOrder(order: NewOrder) {
  const db = await database();
  await db.insert(orders).values(order).onConflictDoNothing({ target: orders.stripeId });
}

export async function findOrder(stripeId: string): Promise<Order | undefined> {
  const db = await database();
  return (await db.select().from(orders).where(eq(orders.stripeId, stripeId)))[0];
}

export async function listOrders() {
  const db = await database();
  const [all, parcels] = await Promise.all([db.select().from(orders).orderBy(desc(orders.createdAt)), db.select().from(shipments)]);
  return all.map((order) => ({ ...order, shipments: parcels.filter(({ orderId }) => orderId === order.id) }));
}

/** Everything the supplier needs, at today's cost. Stops if an item is gone, or if we would lose money on it. */
async function quote({ items, totalCents }: Order, supplier: Supplier) {
  const quoted = await Promise.all(
    items.map(async ({ slug, name, size, colour, quantity }) => {
      const source = await readSource(slug, size, colour);
      if (!source) throw new Refused(`${name} has no supplier details in the catalogue.`);
      const item = { ...source, size, colour, quantity };
      const now = await supplier.getStock(item);
      if (now.stock !== null && now.stock < quantity) throw new Refused(`${name} (${size}) is out of stock at the supplier.`);
      return { ...item, ...now };
    }),
  );
  const cost = quoted.reduce((sum, { costCents, shippingCents, quantity }) => sum + costCents * quantity + shippingCents, 0);
  if (cost >= totalCents) throw new Refused(`This would lose money: it now costs ${money(cost)}, and the customer paid ${money(totalCents)}.`);
  return quoted;
}

/** Sends one order to the supplier, once. Two clicks at the same moment still send it only once. */
export async function sendOrder(id: string) {
  const db = await database();
  const [order] = await db
    .update(orders)
    .set({ sendingAt: new Date(), problem: null })
    .where(and(eq(orders.id, id), eq(orders.status, "paid"), isNull(orders.sendingAt)))
    .returning();
  if (!order) return;

  try {
    const checked = readAddress(order.address);
    if ("problem" in checked) throw new Refused(`The address needs fixing. ${checked.problem}`);
    const supplier = supplierFor(order);
    const items = await quote(order, supplier).catch((error: Error) => {
      // Nothing has been ordered yet, so whatever went wrong here, it can be tried again.
      throw new Refused(error.message);
    });
    const placed = await supplier.placeOrder({ reference: order.id, address: checked.address, items });
    await db.transaction(async (tx) => {
      await tx.insert(shipments).values(placed.orderIds.map((supplierOrderId) => ({ orderId: id, supplierOrderId, request: placed.request })));
      await tx.update(orders).set({ status: "ordered", problem: placed.problem ?? null }).where(eq(orders.id, id));
    });
  } catch (error) {
    const message = (error as Error).message;
    await db
      .update(orders)
      .set(
        error instanceof Refused
          ? { problem: message, sendingAt: null }
          : // It may have gone through, and sending it again could buy it twice.
            { problem: `Check your AliExpress orders before doing anything else: this one may have gone through. ${message}` },
      )
      .where(eq(orders.id, id));
  }
}

/** Asks the supplier where each parcel is. The order moves on once every parcel has. */
export async function updateTracking(id: string) {
  const db = await database();
  const [order] = await db.select().from(orders).where(eq(orders.id, id));
  if (!order || (order.status !== "ordered" && order.status !== "shipped")) return;
  const supplier = supplierFor(order);
  const parcels = await db.select().from(shipments).where(eq(shipments.orderId, id));
  try {
    const found = await Promise.all(parcels.map(async (parcel) => ({ parcel, now: await supplier.getTracking(parcel.supplierOrderId) })));
    const every = (...wanted: string[]) => found.every(({ now }) => wanted.includes(now.status));
    await db.transaction(async (tx) => {
      for (const { parcel, now } of found) {
        await tx.update(shipments).set({ status: now.status, carrier: now.carrier, tracking: now.number }).where(eq(shipments.id, parcel.id));
      }
      const status = every("delivered") ? "delivered" : every("shipped", "delivered") ? "shipped" : order.status;
      await tx.update(orders).set({ status }).where(eq(orders.id, id));
    });
  } catch (error) {
    await db.update(orders).set({ problem: `Could not check tracking. ${(error as Error).message}` }).where(eq(orders.id, id));
  }
}
