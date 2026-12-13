import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import { getSavedPrintavoOrders, isLocalDeliveryStatus, printavoDeliveryOverview, printavoDeliverySchema } from "./printavo-orders.ts";

const order = { order_id: 123, visual_id: "19592", customer_name: "Example Customer", overview: null, address: "2015 E 3rd Street, Tulsa, OK 74104", status_name: "Complete - Local Delivery", due_date: "2026-12-15", salesperson_name: null, fetched_at: "2026-12-11T12:00:00Z", job_id: null, job_status: null };
test("recognizes local-delivery status variants without assuming payment or other completion states", () => {
  for (const label of ["Complete - Local Delivery", "COMPLETE: local delivery", "Completed — Local Delivery"]) assert.equal(isLocalDeliveryStatus(label), true);
  for (const label of ["Complete - Shipping", "Local delivery pending", "Incomplete local delivery", "Quote Complete Local Delivery", "Lost Complete Local Delivery"]) assert.equal(isLocalDeliveryStatus(label), false);
});
test("Printavo delivery drafts default to delivery and require a full destination", () => {
  const draft = { orderId: "123", overview: "Order delivery", address: order.address, salesperson: "", details: "" };
  assert.equal(printavoDeliverySchema.parse(draft).type, "delivery");
  assert.equal(printavoDeliverySchema.parse(draft).orderId, 123);
  assert.equal(printavoDeliverySchema.safeParse({ ...draft, address: "" }).success, false);
  assert.equal(printavoDeliverySchema.safeParse({ ...draft, address: "123 Main St" }).success, false);
  assert.equal(printavoDeliverySchema.safeParse({ ...draft, orderId: "123 or 1=1" }).success, false);
  assert.equal(printavoDeliverySchema.safeParse({ ...draft, orderId: Number.MAX_SAFE_INTEGER + 1 }).success, false);
  assert.equal(printavoDeliverySchema.parse({ ...draft, type: "pickup" }).type, "pickup");
});
test("delivery overview retains the invoice identity and uses nickname or customer", () => {
  assert.equal(printavoDeliveryOverview(order), "Invoice #19592 · Example Customer");
  assert.equal(printavoDeliveryOverview({ ...order, overview: "Staff shirts" }), "Invoice #19592 · Staff shirts");
});
test("saved order lookup uses only the restricted RPC and rejects malformed results", async () => {
  let requests = 0;
  const client = createClient("http://delivery.test", "test-key", { auth: { persistSession: false }, global: { fetch: async (input, init) => {
    requests++;
    assert.equal(new URL(typeof input === "string" ? input : input.url).pathname, "/rest/v1/rpc/delivery_saved_printavo_orders");
    assert.deepEqual(JSON.parse(init.body), { p_order_id: 123 });
    return Response.json(requests === 1 ? [order] : [{ ...order, order_id: "bad" }]);
  } } });
  assert.deepEqual((await getSavedPrintavoOrders(client, 123)).orders, [order]);
  assert.equal((await getSavedPrintavoOrders(client, 123)).ok, false);
});
