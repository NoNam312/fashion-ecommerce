import { createHmac } from "node:crypto";
import { STATES } from "../address";
import { Refused, type Quote, type Supplier, type SupplierItem, type SupplierOrder, type SupplierProduct } from "./types";

// Follows openservice.aliexpress.com, "DropShippers API Developer". Checked 2026-12-31.
const GATEWAY = "https://api-sg.aliexpress.com/sync";

export type AliExpressKeys = {
  appKey: string;
  appSecret: string;
  accessToken: string;
  /** Lets AliExpress charge the linked PayPal account at once. Without it, the owner pays each order by hand. */
  autoPay: boolean;
};

/** Every value joined in order of its name. Account calls, which are paths, also start with the path. */
export function sign(params: Record<string, string>, secret: string, path = "") {
  const joined = Object.keys(params)
    .sort()
    .filter((key) => params[key] !== "")
    .map((key) => key + params[key])
    .join("");
  return createHmac("sha256", secret).update(path + joined, "utf8").digest("hex").toUpperCase();
}

type Json = Record<string, unknown>;
const object = (value: unknown): Json => (value && typeof value === "object" ? (value as Json) : {});
/** Lists arrive either plain or wrapped in an object with one oddly named key. */
const unwrap = (value: unknown): unknown[] => (Array.isArray(value) ? value : (Object.values(object(value)).find(Array.isArray) ?? []));
const list = (value: unknown) => unwrap(value).map(object);
/** Order numbers can be too long for a JavaScript number, which would quietly change their last digits. Those stay text. */
const parse = (body: string) =>
  JSON.parse(body, (_key, value: unknown, context?: { source?: string }) =>
    typeof value === "number" && Number.isInteger(value) && !Number.isSafeInteger(value) ? (context?.source ?? value) : value,
  ) as unknown;
const text = (value: unknown) => (value === undefined || value === null ? "" : String(value));
const yes = (value: unknown) => text(value) === "true";
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

function cents(amount: unknown, currency: unknown) {
  if (currency !== "AUD") throw new Refused(`AliExpress gave a price in ${text(currency) || "no currency"} instead of AUD.`);
  const value = Number(amount);
  if (!Number.isFinite(value) || text(amount) === "") throw new Refused("AliExpress gave a price we could not read.");
  return Math.round(value * 100);
}

const free = (option: Json) =>
  yes(option.free_shipping) || (yes(option.mayHavePFS) && text(option.free_shipping_threshold) !== "" && Number(option.free_shipping_threshold) === 0);

/** The one variant that is this size and colour. Never guesses: a wrong match would send the customer the wrong thing. */
export function matchVariant({ variants }: SupplierProduct, { size, colour, sku }: Pick<SupplierItem, "size" | "colour" | "sku">) {
  const has = (options: string[], wanted: string) => !wanted || options.some((option) => same(option, wanted));
  const found = variants.filter(({ skuAttr, options }) => (sku ? skuAttr === sku : has(options, size) && has(options, colour)));
  if (found.length === 1) return found[0]!;
  const wanted = [size, colour].filter(Boolean).join(", ");
  throw new Refused(`${found.length ? "More than one" : "No"} AliExpress option matches ${wanted}. Add its code to "skus" in the catalogue file.`);
}

/** The body of an order, used for real orders and to show what a practice one would have sent. */
export function orderRequest({ reference, address, items }: SupplierOrder, autoPay: boolean) {
  return {
    ds_extend_request: { payment: { pay_currency: "USD", try_to_pay: String(autoPay) } },
    param_place_order_request4_open_api_d_t_o: {
      // AliExpress ignores a second order with the same reference for 24 hours.
      out_order_id: reference,
      logistics_address: {
        contact_person: address.name,
        full_name: address.name,
        phone_country: "+61",
        mobile_no: address.phone.replace(/^0/, ""),
        address: address.line1,
        ...(address.line2 && { address2: address.line2 }),
        city: address.suburb,
        province: STATES[address.state],
        zip: address.postcode,
        country: "AU",
      },
      product_items: items.map(({ productId, quantity, skuAttr, service }) => ({
        // Text, because a long enough number would lose its last digits.
        product_id: productId,
        product_count: quantity,
        sku_attr: skuAttr,
        logistics_service_name: service,
        order_memo: "Dropshipping order. Please do not include invoices, prices or promotions.",
      })),
    },
  };
}

export function aliexpress(keys: AliExpressKeys, send: typeof fetch = fetch): Supplier {
  async function call(method: string, business: Record<string, unknown>) {
    const params: Record<string, string> = {
      method,
      app_key: keys.appKey,
      access_token: keys.accessToken,
      timestamp: String(Date.now()),
      sign_method: "sha256",
      ...Object.fromEntries(Object.entries(business).map(([key, value]) => [key, typeof value === "string" ? value : JSON.stringify(value)])),
    };
    // In the body and not the address, so customers' details stay out of server logs.
    const body = new URLSearchParams({ ...params, sign: sign(params, keys.appSecret) });
    const response = await send(GATEWAY, { method: "POST", body, signal: AbortSignal.timeout(20_000) });
    if (!response.ok) throw new Error(`AliExpress answered with status ${response.status}.`);
    const answer = object(parse(await response.text()));
    const error = object(answer.error_response);
    // Turned away at the door: a wrong key, an expired login or a missing permission.
    if (answer.error_response) throw new Refused(`AliExpress: ${text(error.sub_msg ?? error.msg) || "unknown error"} (${text(error.sub_code ?? error.code)})`);
    return object(answer[`${method.replaceAll(".", "_")}_response`] ?? answer);
  }

  const getProduct = async (productId: string): Promise<SupplierProduct> => {
    const answer = await call("aliexpress.ds.product.get", { product_id: productId, ship_to_country: "AU", target_currency: "AUD", target_language: "en_US" });
    if (!answer.result) throw new Refused(`AliExpress: ${text(answer.rsp_msg) || "this product could not be found"}.`);
    const result = object(answer.result);
    const base = object(result.ae_item_base_info_dto);
    return {
      title: text(base.subject),
      onSale: text(base.product_status_type) === "onSelling",
      variants: list(result.ae_item_sku_info_dtos).map((sku) => ({
        skuId: text(sku.sku_id),
        skuAttr: text(sku.sku_attr),
        options: list(sku.ae_sku_property_dtos).flatMap((option) => [text(option.property_value_definition_name), text(option.sku_property_value)]).filter(Boolean),
        costCents: cents(sku.offer_sale_price || sku.sku_price, sku.currency_code),
        stock: Number(sku.sku_available_stock) || 0,
      })),
    };
  };

  const getStock = async (item: SupplierItem): Promise<Quote> => {
    const product = await getProduct(item.productId);
    if (!product.onSale) throw new Refused("AliExpress no longer sells this.");
    const { skuId, skuAttr, stock, costCents } = matchVariant(product, item);
    const answer = await call("aliexpress.ds.freight.query", {
      queryDeliveryReq: { quantity: String(item.quantity), shipToCountry: "AU", productId: item.productId, selectedSkuId: skuId, language: "en_US", locale: "en_US", currency: "AUD" },
    });
    const options = list(object(answer.result).delivery_options)
      .filter((option) => yes(option.tracking))
      .map((option) => ({
        service: text(option.code),
        // Despite its name, shipping_fee_cent is in dollars.
        shippingCents: free(option) ? 0 : cents(option.shipping_fee_cent, option.shipping_fee_currency),
      }))
      .sort((a, b) => a.shippingCents - b.shippingCents);
    if (!options[0]) throw new Refused("AliExpress has no tracked delivery to Australia for this.");
    return { skuAttr, stock, costCents, ...options[0] };
  };

  return {
    getProduct,
    getStock,
    async placeOrder(order) {
      const request = orderRequest(order, keys.autoPay);
      const result = object((await call("aliexpress.ds.order.create", request)).result);
      const orderIds = unwrap(result.order_list).map(text);
      if (!yes(result.is_success)) throw new Refused(`AliExpress: ${text(result.error_msg) || "the order was turned down"} (${text(result.error_code)})`);
      if (!orderIds.length) throw new Error("AliExpress took the order but gave no order number.");
      // It also says "success" when the order was made but not paid for.
      const unpaid = !keys.autoPay || text(result.error_msg);
      return { orderIds, request, ...(unpaid && { problem: `Not paid yet. Pay for it in your AliExpress orders. ${text(result.error_msg)}`.trim() }) };
    },
    async getTracking(supplierOrderId) {
      const [tracking, order] = await Promise.all([
        call("aliexpress.ds.order.tracking.get", { ae_order_id: supplierOrderId, language: "en_US" }),
        call("aliexpress.trade.ds.order.get", { single_order_query: { order_id: supplierOrderId } }),
      ]);
      const parcel = list(object(object(tracking.result).data).tracking_detail_line_list)[0];
      const arrived = text(object(order.result).logistics_status) === "BUYER_ACCEPT_GOODS";
      return {
        status: arrived ? "delivered" : parcel ? "shipped" : "waiting",
        carrier: text(parcel?.carrier_name) || null,
        number: text(parcel?.mail_no) || null,
      };
    },
  };
}
