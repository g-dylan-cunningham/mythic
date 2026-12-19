import assert from "node:assert/strict";
import test from "node:test";
import { fetchReportFilters, fetchReportHref, getPrintavoFetchReport } from "./fetch-report.ts";

test("fetch report filters validate redirects and bound pagination", () => {
  assert.deepEqual(fetchReportFilters({ view: ["today"], page: "2", syncRunId: "invalid" }), { scope: "today", page: 2, runId: null });
  for (const page of ["-1", "0", "1.5", "Infinity", "10001", "junk"]) assert.equal(fetchReportFilters({ page }).page, 1);
  assert.equal(fetchReportFilters({ view: "all" }).scope, "latest");
  assert.equal(fetchReportFilters({ syncRunId: "fd181218-0000-4000-8000-000000000701" }).runId, "fd181218-0000-4000-8000-000000000701");
});
test("today navigation drops old fetch context and success counters", () => {
  assert.equal(fetchReportHref({ scope: "today", runId: "old", page: 2 }), "/reporting/printavo-sync?view=today&page=2");
  assert.equal(fetchReportHref(), "/reporting/printavo-sync");
  assert.equal(fetchReportHref({ runId: "test", page: 1 }), "/reporting/printavo-sync?syncRunId=test");
});
test("report uses one narrow RPC and fails closed for malformed or unavailable results", async () => {
  const data = { scope: "today", day: "2026-12-18", latest_run_id: null, selected_run: null, runs: [],
    stats: { checks: 5, new_orders: 0, updated_orders: 0, unchanged_orders: 0, saved_snapshots: 0 }, orders: [], total_orders: 0, page: 1, page_size: 25 };
  const calls = [];
  const client = { async rpc(...args) { calls.push(args); return { data, error: null }; }, from() { throw new Error("No raw payload or per-order queries"); } };
  assert.deepEqual(await getPrintavoFetchReport(client, { scope: "today", runId: "ignored", page: 1 }, "America/Chicago"), data);
  assert.deepEqual(calls, [["printavo_fetch_report", { p_scope: "today", p_run_id: null, p_page: 1, p_timezone: "America/Chicago" }]]);
  assert.equal(await getPrintavoFetchReport({ rpc: async () => ({ data: {}, error: null }) }, { scope: "latest", runId: null, page: 1 }, "America/Chicago"), null);
  assert.equal(await getPrintavoFetchReport({ rpc: async () => ({ data, error: { code: "42501" } }) }, { scope: "latest", runId: null, page: 1 }, "America/Chicago"), null);
});
