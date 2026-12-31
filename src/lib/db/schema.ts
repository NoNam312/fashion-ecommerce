import { boolean, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type { Address } from "../address";

export type OrderStatus = "paid" | "ordered" | "shipped" | "delivered" | "cancelled" | "refunded";
/** What was bought, at the price paid for one. Kept with the order, so later price changes never alter it. */
export type OrderItem = { slug: string; name: string; size: string; colour: string; quantity: number; priceCents: number };

// Changing these needs a new file in drizzle/, listed in drizzle/meta/_journal.json.
export const orders = pgTable("orders", {
  id: uuid().primaryKey().defaultRandom(),
  /** The Stripe checkout this came from. Unique, so hearing about the same payment twice makes one order. */
  stripeId: text("stripe_id").notNull().unique(),
  /** No real money was paid, so nothing real may ever be ordered for it. */
  test: boolean().notNull(),
  status: text().$type<OrderStatus>().notNull().default("paid"),
  email: text().notNull(),
  address: jsonb().$type<Address>().notNull(),
  items: jsonb().$type<OrderItem[]>().notNull(),
  totalCents: integer("total_cents").notNull(),
  /** Anything the owner has to look at, in plain words. */
  problem: text(),
  /** Set just before the order goes to the supplier. While it is set, the order cannot be sent again. */
  sendingAt: timestamp("sending_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const shipments = pgTable("shipments", {
  id: uuid().primaryKey().defaultRandom(),
  orderId: uuid("order_id")
    .notNull()
    .references(() => orders.id),
  supplierOrderId: text("supplier_order_id").notNull().unique(),
  status: text().$type<"waiting" | "shipped" | "delivered">().notNull().default("waiting"),
  carrier: text(),
  tracking: text(),
  /** Exactly what was sent to the supplier, or would have been. */
  request: jsonb(),
});

export type Order = typeof orders.$inferSelect;
export type Shipment = typeof shipments.$inferSelect;
