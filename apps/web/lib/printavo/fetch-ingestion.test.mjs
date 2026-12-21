import assert from "node:assert/strict";
import test from "node:test";
import { runCoordinatedPrintavoFetch, runSinglePrintavoFetch } from "./fetch-ingestion.ts";
import { fetchPrintavoJson, PrintavoHttpError } from "./client.ts";

const claim = { run_id: "fd181218-0000-4000-8000-000000000001", lease: "fd181218-0000-4000-8000-000000000002" };
const options = { perPage: 2, maxPages: 3, pageDelayMs: 2500, retryBaseDelayMs: 5000, maxRetries: 1, requestTimeoutMs: 20000 };
function database(skip) {
  const calls = [];
  return { calls, async rpc(name, args) {
    calls.push({ name, args });
    return { error: null, data: name === "printavo_begin_fetch" ? skip ? { skip_reason: skip } : claim : name === "printavo_store_fetch_page" ? { stored: args.p_orders.length } : true };
  } };
}
test("busy, cooldown and duplicate checks make no vendor request", async () => {
  for (const skip of ["running", "cooldown", "already_checked", "vendor_cooldown"]) {
    const client = database(skip);
    const result = await runCoordinatedPrintavoFetch(client, { origin: "manual", options, fetchPage: async () => { throw new Error("Must not fetch"); } });
    assert.equal(result.skipped, skip); assert.equal(client.calls.length, 1);
  }
});
test("ingestion fetches bounded sorted pages and stops at the last page", async () => {
  const client = database(); const pages = []; const delays = [];
  const result = await runCoordinatedPrintavoFetch(client, { origin: "manual", options, wait: async ms => { delays.push(ms); }, fetchPage: async params => {
    pages.push(params); return { data: [{ id: params.page * 2 }, { id: params.page * 2 + 1 }], meta: { total_pages: 2 } };
  } });
  assert.equal(result.pagesFetched, 2); assert.equal(result.coverageLimited, false); assert.equal(result.snapshotsStored, 4);
  assert.deepEqual(delays, [2500]); assert.equal(pages[0].sortColumn, "updated_at"); assert.equal(pages[0].direction, "desc");
  assert.equal(pages[0].maxRetries, 1); assert.equal(pages[0].requestTimeoutMs, 20000);
  assert.equal(client.calls.at(-1).args.p_succeeded, true);
});
test("hitting the page budget is explicit rather than claiming a full-account sync", async () => {
  const result = await runCoordinatedPrintavoFetch(database(), { origin: "manual", options: { ...options, maxPages: 1 }, fetchPage: async () => ({ data: [{ id: 1 }, { id: 2 }], meta: { total_pages: 10 } }) });
  assert.equal(result.coverageLimited, true); assert.equal(result.pagesFetched, 1);
});
test("bad vendor data marks the run failed without leaking error bodies or credentials", async () => {
  const client = database();
  await assert.rejects(runCoordinatedPrintavoFetch(client, { origin: "manual", options, fetchPage: async () => { throw new Error("https://provider.invalid/?token=SECRET"); } }), /Saved orders were preserved/);
  assert.equal(client.calls.at(-1).args.p_succeeded, false);
  assert.doesNotMatch(JSON.stringify(client.calls), /SECRET|provider.invalid/);
});
test("Retry-After becomes a shared vendor cooldown", async () => {
  const client = database();
  await assert.rejects(runCoordinatedPrintavoFetch(client, { origin: "manual", options, fetchPage: async () => { throw new PrintavoHttpError("Cooldown", 429, null, "https://provider.invalid/orders", 3600000); } }));
  assert.equal(client.calls.at(-1).args.p_details.retry_after_ms, 3600000);
});
test("long Retry-After stops the current worker without sleeping or another vendor call", async () => {
  const previous = globalThis.fetch; let calls = 0;
  globalThis.fetch = async () => { calls++; return new Response("{}", { status: 429, headers: { "Content-Type": "application/json", "Retry-After": "3600" } }); };
  try {
    await assert.rejects(fetchPrintavoJson(new URL("https://provider.invalid/orders?token=TEST"), { maxRetries: 1, maxRetryDelayMs: 10000, requestGate: { acquire: async () => {}, cooldown: async () => {} } }), error => error instanceof PrintavoHttpError && error.retryDelayMs === 3600000);
    assert.equal(calls, 1);
  } finally { globalThis.fetch = previous; }
});

test("scheduled coverage reaches past the old three-page limit and overlaps the prior checkpoint", async () => {
  const client = database();
  const rpc = client.rpc.bind(client);
  client.rpc = async (name, args) => name === "printavo_begin_fetch" ? { data: { ...claim, coverage_since: "2026-12-19T14:00:00Z" }, error: null } : rpc(name, args);
  const pages = [];
  const result = await runCoordinatedPrintavoFetch(client, { origin: "scheduled", options, wait: async () => {}, fetchPage: async ({ page }) => {
    pages.push(page);
    return { data: [{ id: page * 2, updated_at: `2026-12-19T14:0${6 - page}:00Z` }, { id: page * 2 + 1, updated_at: page === 4 ? "2026-12-19T13:58:00Z" : "2026-12-19T14:01:00Z" }], meta: { total_pages: 100 } };
  } });
  assert.deepEqual(pages, [1, 2, 3, 4]);
  assert.equal(result.coverageLimited, false);
  assert.equal(client.calls.at(-1).args.p_details.coverage_complete, true);
});

test("scheduled budget exhaustion and unusable timestamps never claim complete coverage", async () => {
  for (const updated_at of [undefined, "invalid", "2026-12-19T14:10:00Z"]) {
    const client = database(); const rpc = client.rpc.bind(client);
    client.rpc = async (name, args) => name === "printavo_begin_fetch" ? { data: { ...claim, coverage_since: "2026-12-19T14:00:00Z" }, error: null } : rpc(name, args);
    const result = await runCoordinatedPrintavoFetch(client, { origin: "scheduled", options, coverage: { maxPages: 3, budgetMs: 140000, overlapSeconds: 120 }, wait: async () => {}, fetchPage: async ({ page }) => ({ data: [{ id: page, updated_at }], meta: { total_pages: 100 } }) });
    assert.equal(result.coverageLimited, true);
    assert.equal(client.calls.at(-1).args.p_details.coverage_complete, false);
  }
});

test("first scheduled scan establishes coverage only after reaching the end", async () => {
  const client = database();
  const result = await runCoordinatedPrintavoFetch(client, { origin: "scheduled", options, wait: async () => {}, fetchPage: async ({ page }) => ({ data: [{ id: page }], meta: { total_pages: 4 } }) });
  assert.equal(result.pagesFetched, 4);
  assert.equal(client.calls.at(-1).args.p_details.coverage_complete, true);
});

test("manual windows do not submit a scheduled coverage checkpoint", async () => {
  for (const size of [10, 25, 100]) {
    const client = database(); let perPage;
    await runCoordinatedPrintavoFetch(client, { origin: "manual", options: { ...options, maxPages: 1, perPage: size }, fetchPage: async params => {
      perPage = params.perPage;
      return { data: Array.from({ length: size }, (_, i) => ({ id: i + 1 })), meta: { total_pages: 999 } };
    } });
    assert.equal(perPage, size);
    assert.equal(client.calls.at(-1).args.p_details.coverage_complete, undefined);
  }
});

test("duplicate orders shifted between collection pages are stored and counted once", async () => {
  const client = database();
  const result = await runCoordinatedPrintavoFetch(client, { origin: "manual", options, wait: async () => {}, fetchPage: async ({ page }) => ({ data: [{ id: 1 }, { id: page + 1 }], meta: { total_pages: 2 } }) });
  assert.equal(result.scannedOrders, 3);
  assert.deepEqual(client.calls.filter(call => call.name === "printavo_store_fetch_page").map(call => call.args.p_orders.length), [2, 1]);
});

test("time budget stops further scheduled calls without advancing coverage", async () => {
  const client = database(); let clock = 0; let calls = 0;
  const result = await runCoordinatedPrintavoFetch(client, { origin: "scheduled", options, now: () => clock, wait: async () => {}, fetchPage: async () => {
    calls++; clock = 130000; return { data: [{ id: 1 }], meta: { total_pages: 10 } };
  } });
  assert.equal(calls, 1); assert.equal(result.coverageLimited, true);
  assert.equal(client.calls.at(-1).args.p_details.coverage_complete, false);
});

test("single-order refresh uses a GET, shares ingestion, and never advances scheduled coverage", async () => {
  const client = database(); let requested;
  const result = await runSinglePrintavoFetch(client, 123, { fetchOrder: async id => { requested = id; return { id, orderstatus_id: 456 }; } });
  assert.equal(requested, 123); assert.equal(result.updated, true);
  assert.equal(client.calls[0].args.p_origin, "order");
  assert.equal(client.calls.at(-1).args.p_details.coverage_complete, undefined);
  assert.deepEqual(client.calls.find(call => call.name === "printavo_store_fetch_page").args.p_orders, [{ id: 123, orderstatus_id: 456 }]);
});
test("single-order cooldown sends no request; mismatched identities fail without storing", async () => {
  for (const skipped of ["running", "cooldown", "vendor_cooldown"]) {
    const result = await runSinglePrintavoFetch(database(skipped), 123, { fetchOrder: async () => { throw new Error("Must not fetch"); } });
    assert.equal(result.skipped, skipped);
  }
  const client = database();
  await assert.rejects(runSinglePrintavoFetch(client, 123, { fetchOrder: async () => ({ id: 456 }) }), /Saved order/);
  assert.equal(client.calls.some(call => call.name === "printavo_store_fetch_page"), false);
  assert.equal(client.calls.at(-1).args.p_succeeded, false);
});
test("every retry acquires another shared permit and propagates vendor cooldown", async () => {
  const previous = globalThis.fetch; let calls = 0; let permits = 0; const cooldowns = [];
  globalThis.fetch = async () => ++calls === 1 ? new Response("{}", { status: 429, headers: { "Content-Type": "application/json", "Retry-After": "0" } }) : Response.json({ ok: true });
  try {
    const result = await fetchPrintavoJson(new URL("https://provider.invalid/orders"), { maxRetries: 1, requestGate: { acquire: async () => { permits++; }, cooldown: async ms => { cooldowns.push(ms); } } });
    assert.equal(result.ok, true); assert.equal(permits, 2); assert.deepEqual(cooldowns, [0]);
  } finally { globalThis.fetch = previous; }
});
