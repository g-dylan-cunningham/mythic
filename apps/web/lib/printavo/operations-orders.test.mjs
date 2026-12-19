import assert from "node:assert/strict";
import test from "node:test";
import {
  PRINTAVO_OPERATIONS_STAGES,
  matchesOperationsFilter,
  operationsBusinessDate,
  orderDateKey,
  selectOperationsOrders,
  summarizeOperationsOrder,
} from "./operations-orders.ts";

const saved = "2026-12-17T19:01:34.641Z";
function fixture(overrides = {}) {
  return { id: 1, visual_id: 20014, order_nickname: "ASA Education Giveaways", orderstatus: { id: 120802, name: "Schedule & Order Garments " }, amount_paid: "0", amount_outstanding: "3067", stats: { paid: false }, due_date: "2026-12-17T11:00:00.000-06:00", ...overrides };
}
function summary(overrides = {}) { return summarizeOperationsOrder(fixture(overrides), saved); }

test("all 37 verified Mythic statuses are mapped by external ID, independently of label edits", () => {
  assert.equal(Object.keys(PRINTAVO_OPERATIONS_STAGES).length, 37);
  const renamed = summary({ orderstatus: { id: 120802, name: "New staff label" } });
  assert.equal(renamed.stage.group, "apparel");
  assert.equal(renamed.statusName, "New staff label");
  assert.match(renamed.stageSource.heading, /120802/);
  assert.match(renamed.stageSource.lines.join(" "), /New staff label/);
  assert.equal(renamed.stageSource.savedAt, saved);
  assert.equal(summary({ orderstatus: null, orderstatus_id: 37024 }).stage.group, "production");
});

test("unknown or missing statuses remain visible for review rather than disappearing", () => {
  for (const orderstatus of [null, { id: 999999, name: "New status" }]) {
    const order = summary({ orderstatus });
    assert.equal(order.active, true);
    assert.equal(order.stage.label, "Stage needs review");
  }
});

test("an unpaid quote, archived quote, credit, or template is not a collection task", () => {
  for (const id of [37017, 338710, 475399, 475398, 51702, 340042, 353542]) {
    const order = summary({ orderstatus: { id, name: "Vendor label" } });
    assert.equal(order.active, false);
    assert.equal(order.payment.hasOpenBalance, false);
    assert.equal(matchesOperationsFilter(order, "balance"), false);
  }
});

test("payment remains independent of stage, with partial payments and agreed terms", () => {
  const partial = summary({ orderstatus: { id: 492558, name: "In Production" }, amount_paid: "100" });
  assert.equal(partial.stage.label, "In production");
  assert.equal(partial.payment.label, "Partially paid");
  assert.equal(partial.payment.hasOpenBalance, true);
  const terms = summary({ orderstatus: { id: 340408, name: "Complete - Payment Terms Established" } });
  assert.equal(terms.payment.label, "Terms established");
  assert.match(terms.paymentSource.lines.join(" "), /not assumed overdue/);
  const paid = summary({ stats: { paid: true }, amount_paid: "3067", amount_outstanding: 0 });
  assert.equal(paid.stage.group, "apparel");
  assert.equal(paid.payment.label, "Paid");
});

test("zero dollars or absent fields do not fabricate payment; contradictory paid data is flagged", () => {
  assert.equal(summary({ amount_outstanding: 0 }).payment.label, "No balance");
  assert.equal(summary({ stats: null, amount_paid: null, amount_outstanding: null }).payment.label, "Payment unknown");
  assert.equal(summary({ stats: { paid: true } }).payment.label, "Review payment");
  assert.equal(summary({ stats: { paid: true } }).payment.hasOpenBalance, true);
  const settled = summary({ stats: null, amount_paid: "90", amount_outstanding: "0" });
  assert.equal(settled.payment.label, "Paid");
  assert.match(settled.paymentSource.lines.join(" "), /positive amount paid/);
});

test("completed orders keep financial follow-up without reopening production or garment sourcing", () => {
  const complete = summary({ orderstatus: { id: 49208, name: "Complete" }, amount_outstanding: 0, amount_paid: 90 });
  assert.equal(complete.active, false);
  assert.equal(matchesOperationsFilter(complete, "history"), true);
  const unpaid = summary({ orderstatus: { id: 49208, name: "Complete" } });
  assert.equal(unpaid.active, true);
  assert.equal(matchesOperationsFilter(unpaid, "balance"), true);
  assert.equal(matchesOperationsFilter(unpaid, "production"), false);
  const pickedUp = summary({ orderstatus: { id: 343971, name: "Picked Up - Payment Not Collected" } });
  assert.equal(pickedUp.stage.group, "closeout");
  assert.match(pickedUp.stageSource.heading, /343971/);
  assert.match(pickedUp.stageSource.lines.join(" "), /pickup with payment/);
  const delivery = summary({ orderstatus: { id: 557892, name: "Complete - Local Delivery" } });
  assert.match(delivery.stageSource.lines.join(" "), /not delivery completion evidence/);
});

test("mixed or blank garment flags are not promoted to ordered or received", () => {
  const line = { category: "Printed Apparel", total_quantities: 10, style_number: "5000", color: "Black" };
  const mixed = summary({ lineitems_attributes: [{ ...line, goods_status: "ordered" }, { ...line, goods_status: "" }] });
  assert.equal(mixed.apparel.label, "Marked ordered · some unmarked");
  assert.match(mixed.apparel.detail, /1 ordered, 0 marked in, 1 blank/);
  assert.equal(summary({ lineitems_attributes: [{ ...line, goods_status: "in" }] }).apparel.label, "Marked in");
  const filtered = summary({ lineitems_attributes: [
    { ...line, goods_status: "need_ordering" },
    { ...line, total_quantities: 0, goods_status: "ordered" },
    { ...line, category: "Products", goods_status: "ordered" },
    { ...line, category: "DTF", style_description: "Do not order; add-on decoration", goods_status: "" },
  ] });
  assert.equal(filtered.apparel.label, "Needs ordering");
  assert.match(filtered.apparel.detail, /1 need ordering, 0 ordered/);
});

test("due dates preserve Printavo's recorded calendar day and disclose the original time offset", () => {
  const order = summary({ due_date: "2026-12-17T00:15:00+14:00" });
  assert.equal(order.dueKey, "2026-12-17");
  assert.match(order.dueSource.lines.join(" "), /00:15 UTC\+14:00/);
  assert.match(order.dueSource.lines.join(" "), /not a scheduled pickup or delivery/);
  assert.equal(orderDateKey("2026-02-30"), null);
  assert.equal(orderDateKey("no date"), null);
  assert.equal(orderDateKey(null), null);
  assert.equal(operationsBusinessDate(new Date("2026-12-18T02:00:00Z")), "2026-12-17");
});

test("filters search all loaded records and sort by stage then due, without mutating the input", () => {
  const orders = [
    summary({ id: 3, orderstatus: { id: 49527, name: "Complete - Awaiting Pickup" }, due_date: "2026-01-01" }),
    summary({ id: 2, order_nickname: "Church Studio", due_date: "2026-12-31" }),
    summary({ id: 1 }),
    summary({ id: 4, orderstatus: { id: 338710, name: "Quote Sent" } }),
  ];
  assert.deepEqual(selectOperationsOrders(orders, "active", "").map(o => o.id), [1, 2, 3]);
  assert.deepEqual(orders.map(o => o.id), [3, 2, 1, 4]);
  assert.deepEqual(selectOperationsOrders(orders, "apparel", "CHURCH").map(o => o.id), [2]);
  assert.equal(selectOperationsOrders(orders, "quotes", "").length, 1);
});
