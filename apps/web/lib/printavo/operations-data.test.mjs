import assert from "node:assert/strict";
import test from "node:test";
import { getOperationsOrderSummary, getOperationsOrderLines, getOperationsOverview } from "./operations-data.ts";

function savedClient(data, error = null) {
  const queries = [];
  return { queries, from(table) {
    const query = { table };
    queries.push(query);
    return { select(columns) {
      query.columns = columns;
      return { eq(column, value) {
        query.filter = [column, value];
        return { async maybeSingle() { return { data, error }; } };
      } };
    } };
  } };
}

test("order header queries exclude line items and never normalize apparel", async () => {
  const row = { id: 42, printavo_order_id: 42, fetched_at: "2026-12-18T10:00:00Z", order_nickname: "Saved order", stats: { paid: true } };
  Object.defineProperty(row, "lineitems_attributes", { get() { throw new Error("Header must not touch line items"); } });
  const client = savedClient(row);
  const result = await getOperationsOrderSummary(client, 42);
  assert.equal(result.ok, true);
  assert.equal(result.data.order.name, "Saved order");
  assert.equal("apparel" in result.data.order, false);
  assert.equal("lines" in result.data, false);
  assert.deepEqual(client.queries[0].filter, ["printavo_order_id", 42]);
  assert.doesNotMatch(client.queries[0].columns, /lineitems|(?:^|,)payload(?:,|$)|\*/);
});

test("expanded apparel uses a separate exact-order projection and normalized lines", async () => {
  const client = savedClient({ printavo_order_id: 42, fetched_at: "2026-12-18T10:00:00Z", lineitems_attributes: [{ id: 7, style_number: "5000", category: "Printed Apparel", color: "Red", total_quantities: 5, goods_status: "ordered" }] });
  const result = await getOperationsOrderLines(client, 42);
  assert.equal(result.data.lines.length, 1);
  assert.equal(result.data.lines[0].quantity, 5);
  assert.equal(result.data.apparel.label, "Marked ordered");
  assert.match(client.queries[0].columns, /lineitems_attributes:payload->lineitems_attributes/);
  assert.doesNotMatch(client.queries[0].columns, /amount_paid|customer|(?:^|,)payload(?:,|$)|\*/);
  assert.deepEqual(client.queries[0].filter, ["printavo_order_id", 42]);
});

test("detail readers distinguish missing snapshots from invalid data or query failures", async () => {
  assert.deepEqual(await getOperationsOrderSummary(savedClient(null), 42), { ok: true, data: null });
  assert.deepEqual(await getOperationsOrderSummary(savedClient({ id: 43, printavo_order_id: 42 }), 42), { ok: false, data: null });
  assert.deepEqual(await getOperationsOrderLines(savedClient({ printavo_order_id: 42, lineitems_attributes: {} }), 42), { ok: false, data: null });
  assert.deepEqual(await getOperationsOrderLines(savedClient(null, { code: "42501" }), 42), { ok: false, data: null });
});

test("homepage list, count and sync indicators use one compact reader", async () => {
  const calls = [];
  const data = { rows: [{ printavo_order_id: 42, fetched_at: "2026-12-18T10:00:00Z", payload: { id: 42, order_nickname: "Compact order" } }], total_saved: 81, latest_run: null, last_success: null };
  const result = await getOperationsOverview({ async rpc(name) { calls.push(name); return { data, error: null }; }, from() { throw new Error("No separate list or history query"); } });
  assert.deepEqual(calls, ["operations_order_overview"]);
  assert.equal(result.orders[0].name, "Compact order"); assert.equal(result.totalSaved, 81); assert.equal(result.ok, true);
  assert.equal((await getOperationsOverview({ rpc: async () => ({ data: {}, error: null }) })).ok, false);
});
