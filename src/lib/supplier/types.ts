import type { Address } from "../address";

/** One thing to buy, in the supplier's terms. */
export type SupplierItem = {
  productId: string;
  size: string;
  colour: string;
  quantity: number;
  /** The supplier's own code for this size and colour, when the owner has pinned it. */
  sku?: string;
  /** What we expect to pay for one, from our own records. */
  costCents: number;
  shippingCents: number;
};

export type SupplierVariant = { skuId: string; skuAttr: string; options: string[]; costCents: number; stock: number };
export type SupplierProduct = { title: string; onSale: boolean; variants: SupplierVariant[] };

/** What this item costs right now, delivered. `stock` is null when we cannot know. */
export type Quote = { skuAttr: string | null; stock: number | null; costCents: number; shippingCents: number; service: string | null };

export type SupplierOrder = { reference: string; address: Address; items: (SupplierItem & Quote)[] };
export type Placed = { orderIds: string[]; /** Set when the owner still has to do something, such as pay. */ problem?: string; request: unknown };
export type Tracking = { status: "waiting" | "shipped" | "delivered"; carrier: string | null; number: string | null };

export interface Supplier {
  getProduct(productId: string): Promise<SupplierProduct>;
  getStock(item: SupplierItem): Promise<Quote>;
  placeOrder(order: SupplierOrder): Promise<Placed>;
  getTracking(supplierOrderId: string): Promise<Tracking>;
}

/** The supplier said no, so nothing was ordered and it is safe to try again. Any other error may have gone through. */
export class Refused extends Error {}
