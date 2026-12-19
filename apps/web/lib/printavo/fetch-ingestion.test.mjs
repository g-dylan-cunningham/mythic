import assert from "node:assert/strict";
import test from "node:test";
import { runCoordinatedPrintavoFetch } from "./fetch-ingestion.ts";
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
    await assert.rejects(fetchPrintavoJson(new URL("https://provider.invalid/orders?token=TEST"), { maxRetries: 1, maxRetryDelayMs: 10000 }), error => error instanceof PrintavoHttpError && error.retryDelayMs === 3600000);
    assert.equal(calls, 1);
  } finally { globalThis.fetch = previous; }
});
