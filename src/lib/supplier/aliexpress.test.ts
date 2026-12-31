import { describe, expect, it, vi } from "vitest";
import { aliexpress, matchVariant, sign } from "./aliexpress";
import { Refused, type SupplierItem } from "./types";

const keys = { appKey: "1", appSecret: "s", accessToken: "t", autoPay: true };
const item: SupplierItem = { productId: "1005000000000001", size: "M", colour: "blue", quantity: 1, costCents: 5000, shippingCents: 700 };
const address = { name: "Test Person", phone: "0412345678", line1: "1 Test St", line2: "", suburb: "Carlton", state: "VIC", postcode: "3053" } as const;
const order = { reference: "ref-1", address, items: [{ ...item, skuAttr: "14:1;5:2", stock: 5, service: "STD" }] };

/** Answers each AliExpress method with a canned reply, and remembers what was asked. */
function link(answers: Record<string, string>, options = keys) {
  const asked: URLSearchParams[] = [];
  const send = vi.fn(async (_url: unknown, init?: RequestInit) => {
    const body = init!.body as URLSearchParams;
    asked.push(body);
    return new Response(answers[body.get("method")!] ?? "{}");
  });
  return { supplier: aliexpress(options, send as typeof fetch), asked, send };
}
const product = (skus: string, status = "onSelling") =>
  `{"aliexpress_ds_product_get_response":{"result":{"ae_item_base_info_dto":{"subject":"Jorts","product_status_type":"${status}"},"ae_item_sku_info_dtos":{"ae_item_sku_info_d_t_o":[${skus}]}},"rsp_code":200}}`;
const sku = (id: string, colour: string, size: string, currency = "AUD") =>
  `{"sku_id":"${id}","sku_attr":"14:${id};5:${size}","offer_sale_price":"49.69","sku_price":"99.00","currency_code":"${currency}","sku_available_stock":8,"ae_sku_property_dtos":{"ae_sku_property_d_t_o":[{"sku_property_value":"x","property_value_definition_name":"${colour}"},{"sku_property_value":"${size}"}]}}`;
const freight = (...options: object[]) =>
  JSON.stringify({ aliexpress_ds_freight_query_response: { result: { success: true, delivery_options: { delivery_option_d_t_o: options } } } });

describe("the AliExpress link", () => {
  it("signs requests exactly like the two examples in AliExpress's documentation", () => {
    const common = { sign_method: "sha256", timestamp: "1517820392000" };
    expect(
      sign({ ...common, app_key: "123456", access_token: "test", aliexpress_category_id: "200135143", method: "aliexpress.logistics.redefining.getonlinelogisticsinfo" }, "helloworld"),
    ).toBe("F7F7926B67316C9D1E8E15F7E66940ED3059B1638C497D77973F30046EFB5BBB");
    expect(sign({ ...common, app_key: "12345678", code: "3_500102_JxZ05Ux3cnnSSUm6dCxYg6Q26" }, "helloworld", "/auth/token/create")).toBe(
      "35607762342831B6A417A0DED84B79C05FEFBF116969C48AD6DC00279A9F4D81",
    );
  });

  it("finds the right size and colour, with its price, stock and cheapest tracked delivery", async () => {
    const { supplier } = link({
      "aliexpress.ds.product.get": product([sku("1", "Blue", "M"), sku("2", "Black", "M"), sku("3", "Blue", "L")].join()),
      "aliexpress.ds.freight.query": freight(
        { code: "SLOW", tracking: false, shipping_fee_cent: "1.00", shipping_fee_currency: "AUD" },
        { code: "DEAR", tracking: true, shipping_fee_cent: "20.00", shipping_fee_currency: "AUD" },
        { code: "STD", tracking: true, shipping_fee_cent: "7.12", shipping_fee_currency: "AUD" },
      ),
    });
    expect(await supplier.getStock(item)).toEqual({ skuAttr: "14:1;5:M", stock: 8, costCents: 4969, shippingCents: 712, service: "STD" });
  });

  it("never guesses which option to buy", () => {
    const variant = (skuAttr: string, ...options: string[]) => ({ skuId: skuAttr, skuAttr, options, costCents: 1, stock: 1 });
    const jorts = { title: "", onSale: true, variants: [variant("a", "Dark blue", "M"), variant("b", "Black", "M", "China"), variant("c", "Black", "M", "Spain")] };
    expect(() => matchVariant(jorts, { size: "M", colour: "blue" })).toThrow("No AliExpress option matches M, blue");
    expect(() => matchVariant(jorts, { size: "M", colour: "black" })).toThrow("More than one");
    expect(matchVariant(jorts, { size: "M", colour: "blue", sku: "a" }).skuAttr).toBe("a");
  });

  it("stops at a listing that is gone, a foreign price, or no tracked delivery", async () => {
    const ask = (answers: Record<string, string>) => link(answers).supplier.getStock(item);
    await expect(ask({ "aliexpress.ds.product.get": product(sku("1", "Blue", "M"), "offline") })).rejects.toThrow("no longer sells");
    await expect(ask({ "aliexpress.ds.product.get": product(sku("1", "Blue", "M", "USD")) })).rejects.toThrow("USD instead of AUD");
    await expect(ask({ "aliexpress.ds.product.get": product(sku("1", "Blue", "M")), "aliexpress.ds.freight.query": freight() })).rejects.toThrow("no tracked delivery");
  });

  it("orders for the customer's address, and keeps every digit of a long order number", async () => {
    const { supplier, asked } = link({
      "aliexpress.ds.order.create": `{"aliexpress_ds_order_create_response":{"result":{"is_success":true,"order_list":{"number":[81983520498513159999]}}}}`,
    });
    const placed = await supplier.placeOrder(order);
    expect(placed.orderIds).toEqual(["81983520498513159999"]);
    expect(placed.problem).toBeUndefined();
    const sent = JSON.parse(asked[0]!.get("param_place_order_request4_open_api_d_t_o")!);
    expect(sent.out_order_id).toBe("ref-1");
    expect(sent.logistics_address).toMatchObject({ contact_person: "Test Person", mobile_no: "412345678", province: "Victoria", city: "Carlton", zip: "3053", country: "AU" });
    expect(sent.product_items).toEqual([expect.objectContaining({ product_id: "1005000000000001", product_count: 1, sku_attr: "14:1;5:2", logistics_service_name: "STD" })]);
  });

  it("says so when the order was made but not paid for, which AliExpress calls a success", async () => {
    const answer = (message: string) => ({ "aliexpress.ds.order.create": `{"aliexpress_ds_order_create_response":{"result":{"is_success":true,"error_msg":"${message}","order_list":{"number":[7]}}}}` });
    expect(await link(answer("OrderCreated, autoPay fail:APIPayFail")).supplier.placeOrder(order)).toMatchObject({ orderIds: ["7"], problem: expect.stringContaining("APIPayFail") });
    const { supplier, asked } = link(answer(""), { ...keys, autoPay: false });
    expect(await supplier.placeOrder(order)).toMatchObject({ problem: expect.stringContaining("Not paid yet") });
    expect(asked[0]!.get("ds_extend_request")).toContain(`"try_to_pay":"false"`);
  });

  it("tells a clear no apart from an answer that never came", async () => {
    const no = link({ "aliexpress.ds.order.create": `{"aliexpress_ds_order_create_response":{"result":{"is_success":false,"error_msg":"Please enter a city","error_code":"B"}}}` });
    await expect(no.supplier.placeOrder(order)).rejects.toBeInstanceOf(Refused);
    const lost = aliexpress(keys, (async () => Promise.reject(new Error("timed out"))) as typeof fetch);
    await expect(lost.placeOrder(order)).rejects.not.toBeInstanceOf(Refused);
  });

  it("reads tracking", async () => {
    const tracking = `{"aliexpress_ds_order_tracking_get_response":{"result":{"ret":true,"data":{"tracking_detail_line_list":{"tracking_detail":[{"carrier_name":"AliExpress standard shipping","mail_no":"420979"}]}}}}}`;
    const { supplier } = link({ "aliexpress.ds.order.tracking.get": tracking });
    expect(await supplier.getTracking("7")).toEqual({ status: "shipped", carrier: "AliExpress standard shipping", number: "420979" });
    expect(await link({}).supplier.getTracking("7")).toEqual({ status: "waiting", carrier: null, number: null });
  });
});
