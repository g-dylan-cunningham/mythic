import assert from "node:assert/strict";
import test from "node:test";
import { savedOrderId, orderDetailHref, deliveryPlanHref } from "./order-links.ts";

test("order URLs accept only positive safe integer IDs", () => {
  assert.equal(savedOrderId("24959079"), 24959079);
  for (const input of ["0", "-1", "1e4", "2.4", "02", "9007199254740992", "abc", ""]) assert.equal(savedOrderId(input), null);
});

test("return navigation uses internal routes and rejects malformed context", () => {
  const run = "d0895a3b-e8f0-4b62-9b3e-7626dc1e8e70";
  assert.equal(orderDetailHref(42, "2026-12-18", run), `/orders/42?returnDate=2026-12-18&returnRun=${run}`);
  assert.equal(orderDetailHref(42, "https://outside.example", "https://outside.example"), "/orders/42");
  assert.equal(deliveryPlanHref("2026-12-18", run, "job"), `/delivery-planning?date=2026-12-18&view=day&run=${run}#delivery-job-job`);
  assert.equal(deliveryPlanHref("2026-12-18"), "/delivery-planning?date=2026-12-18&view=week");
});
