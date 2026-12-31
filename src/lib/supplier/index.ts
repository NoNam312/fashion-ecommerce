import { aliexpress, orderRequest } from "./aliexpress";
import { Refused, type Supplier } from "./types";

/** Works from our own records, for when there is no link to AliExpress. The owner places these orders by hand. */
const manual: Supplier = {
  getProduct: async () => {
    throw new Refused("Not linked to AliExpress yet.");
  },
  getStock: async ({ sku, costCents, shippingCents }) => ({ skuAttr: sku ?? null, stock: null, costCents, shippingCents, service: null }),
  placeOrder: async () => {
    throw new Refused("Not linked to AliExpress yet. Place this order there by hand.");
  },
  getTracking: async () => ({ status: "waiting", carrier: null, number: null }),
};

/** Looks things up for real if it can, but has no way to order: it only shows what would have been sent. */
export const practice = (real: Pick<Supplier, "getProduct" | "getStock">): Supplier => ({
  getProduct: (productId) => real.getProduct(productId),
  getStock: (item) => real.getStock(item),
  placeOrder: async (order) => ({ orderIds: [`PRACTICE-${order.reference}`], request: orderRequest(order, false) }),
  getTracking: async (supplierOrderId) => ({ status: "shipped", carrier: "Practice", number: supplierOrderId }),
});

function linked(): Supplier | undefined {
  const { ALIEXPRESS_APP_KEY: appKey, ALIEXPRESS_APP_SECRET: appSecret, ALIEXPRESS_ACCESS_TOKEN: accessToken, ALIEXPRESS_AUTO_PAY } = process.env;
  return appKey && appSecret && accessToken ? aliexpress({ appKey, appSecret, accessToken, autoPay: ALIEXPRESS_AUTO_PAY === "yes" }) : undefined;
}

/** An order nobody really paid for can only ever be practised. */
export const supplierFor = ({ test }: { test: boolean }): Supplier => (test ? practice(linked() ?? manual) : (linked() ?? manual));
