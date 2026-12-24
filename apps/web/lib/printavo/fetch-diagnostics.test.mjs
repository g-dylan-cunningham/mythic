import assert from "node:assert/strict";
import test from "node:test";
import { z } from "zod";
import { logPrintavoFetch } from "./fetch-diagnostics.ts";
import { PrintavoConfigurationError, PrintavoHttpError } from "./client.ts";
import { createPrintavoRequestGate, PrintavoRequestGateError } from "./request-limit.ts";
import { runCoordinatedPrintavoFetch, runSinglePrintavoFetch } from "./fetch-ingestion.ts";

const run = { run_id: "fd181218-0000-4000-8000-000000000001", lease: "fd181218-0000-4000-8000-000000000002" };
const options = { perPage: 10, maxPages: 1, pageDelayMs: 2500, retryBaseDelayMs: 5000, maxRetries: 1, requestTimeoutMs: 20000 };
const secret = "PRIVATE_TOKEN_AND_CUSTOMER_DATA";
function capture(t) {
  const lines = [];
  for (const level of ["info", "error"]) t.mock.method(console, level, (...args) => lines.push({ level, text: args.join(" ") }));
  return { lines, events: () => lines.map(line => JSON.parse(line.text.replace(/^\[printavo.fetch\] /, ""))) };
}
function database(handler) {
  const calls = [];
  return { calls, async rpc(name, args) {
    calls.push({ name, args });
    return handler?.(name, args) ?? { error: null, data: name === "printavo_begin_fetch" ? run : name === "printavo_store_fetch_page" ? { stored: args.p_orders.length } : true };
  } };
}

test("diagnostics serialize only safe context, HTTP status, database code and bounded validation clues", t => {
  const logs = capture(t);
  const context = { origin: "manual", stage: "vendor_request", run_id: run.run_id, request: secret, headers: { authorization: secret } };
  logPrintavoFetch("failed", context, new PrintavoHttpError(secret, 401, { customer: secret }, `https://example.invalid/?token=${secret}`));
  logPrintavoFetch("failed", { ...context, stage: "page_storage" }, { code: "42501", message: secret, details: secret, hint: secret });
  logPrintavoFetch("failed", context, new PrintavoConfigurationError(secret));
  logPrintavoFetch("failed", context, new Error(secret));
  logPrintavoFetch("failed", context, { code: secret, message: secret });
  const invalid = z.record(z.string(), z.number()).safeParse({ [secret]: secret });
  logPrintavoFetch("failed", { ...context, stage: "vendor_validation" }, invalid.error);
  const events = logs.events();
  assert.equal(events[0].http_status, 401);
  assert.equal(events[1].db_code, "42501");
  assert.equal(events[2].error_kind, "vendor_configuration");
  assert.equal(events[4].db_code, undefined);
  assert.deepEqual(events[5].validation_paths, ["*"]);
  assert.equal(logs.lines.every(line => line.level === "error"), true);
  assert.doesNotMatch(JSON.stringify(logs.lines), new RegExp(`${secret}|authorization|example.invalid|stack|lease`));
  logPrintavoFetch("failed", { ...context, run_id: secret }, new Error(secret));
  assert.deepEqual(logs.events().at(-1), { event: "diagnostic_invalid" });
});

test("HTTP failure identifies the run and page, preserves the public error, and makes no extra fetch", async t => {
  const logs = capture(t); const client = database(); let fetches = 0;
  await assert.rejects(runCoordinatedPrintavoFetch(client, { origin: "scheduled", options, fetchPage: async () => {
    fetches++;
    throw new PrintavoHttpError(secret, 403, secret, secret);
  } }), /Saved orders were preserved/);
  const failure = logs.events().find(event => event.event === "failed");
  assert.equal(failure.stage, "vendor_request"); assert.equal(failure.run_id, run.run_id);
  assert.equal(failure.page, 1); assert.equal(failure.http_status, 403); assert.equal(fetches, 1);
  assert.equal(client.calls.at(-1).args.p_succeeded, false);
  assert.doesNotMatch(JSON.stringify(logs.lines), new RegExp(secret));
});

test("claim, vendor validation, storage and completion failures retain their stages and safe DB codes", async t => {
  const logs = capture(t);
  for (const [rpc, stage] of [["printavo_begin_fetch", "claim"], ["printavo_store_fetch_page", "page_storage"], ["printavo_finish_fetch", "completion"]]) {
    const client = database((name, args) => name === rpc && args.p_succeeded !== false ? { error: { code: "PGRST202", message: secret }, data: null } : undefined);
    await assert.rejects(runCoordinatedPrintavoFetch(client, { origin: "manual", options, fetchPage: async () => ({ data: [{ id: 1 }] }) }));
    assert.equal(logs.events().at(-1).stage, stage); assert.equal(logs.events().at(-1).db_code, "PGRST202");
  }
  await assert.rejects(runCoordinatedPrintavoFetch(database(), { origin: "manual", options, fetchPage: async () => ({ data: [{ id: secret, customer: secret }] }) }));
  assert.equal(logs.events().at(-1).stage, "vendor_validation");
  assert.deepEqual(logs.events().at(-1).validation_paths, ["data.*.id"]);
  assert.doesNotMatch(JSON.stringify(logs.lines), new RegExp(secret));
});

test("request permit failures expose only gate reason/code; timeout and malformed responses are classified", async t => {
  const logs = capture(t);
  const gate = createPrintavoRequestGate({ rpc: async () => ({ data: null, error: { code: "42501", message: secret } }) });
  await assert.rejects(runCoordinatedPrintavoFetch(database(), { origin: "manual", options, fetchPage: async () => { await gate.acquire(); } }));
  assert.equal(logs.events().at(-1).error_kind, "request_gate");
  assert.equal(logs.events().at(-1).db_code, "42501");
  for (const [error, kind] of [[new DOMException(secret, "TimeoutError"), "timeout"], [new SyntaxError(secret), "vendor_response_parse"], [new PrintavoRequestGateError(secret, "worker_configuration"), "request_gate"]]) {
    await assert.rejects(runCoordinatedPrintavoFetch(database(), { origin: "manual", options, fetchPage: async () => { throw error; } }));
    assert.equal(logs.events().at(-1).error_kind, kind);
  }
  assert.doesNotMatch(JSON.stringify(logs.lines), new RegExp(secret));
});

test("secondary failure recording is logged without masking the primary failure", async t => {
  const logs = capture(t);
  for (const throws of [true, false]) {
    const client = database((name) => {
      if (name === "printavo_finish_fetch") {
        if (throws) throw new Error(secret);
        return { error: { code: "42501", message: secret }, data: null };
      }
    });
    await assert.rejects(runCoordinatedPrintavoFetch(client, { origin: "manual", options, fetchPage: async () => { throw new PrintavoHttpError(secret, 401, secret, secret); } }), /Saved orders were preserved/);
    assert.equal(logs.events().at(-2).http_status, 401);
    assert.equal(logs.events().at(-1).stage, "failure_recording");
  }
  assert.doesNotMatch(JSON.stringify(logs.lines), new RegExp(secret));
});

test("fetches log one completion summary and stay silent for expected skips", async t => {
  const logs = capture(t);
  await runCoordinatedPrintavoFetch(database(), { origin: "manual", options, fetchPage: async () => ({ data: [{ id: 1, customer: secret }] }) });
  assert.equal(logs.events().length, 1);
  assert.equal(logs.events().at(-1).event, "completed");
  assert.equal(logs.events().at(-1).orders_checked, 1);
  assert.equal(logs.events().at(-1).snapshots_stored, 1);
  await runSinglePrintavoFetch(database(), 123, { fetchOrder: async () => ({ id: 123, customer: secret }) });
  assert.equal(logs.events().length, 2);
  assert.equal(logs.events().at(-1).event, "completed");
  assert.equal(logs.events().at(-1).origin, "order");
  for (const reason of ["running", "cooldown", "already_checked", "vendor_cooldown"]) {
    const skipped = database(name => name === "printavo_begin_fetch" ? { data: { skip_reason: reason }, error: null } : undefined);
    for (const origin of ["manual", "scheduled"]) {
      const result = await runCoordinatedPrintavoFetch(skipped, { origin, options, fetchPage: async () => { throw new Error("Must not call"); } });
      assert.equal(result.skipped, reason);
    }
    const result = await runSinglePrintavoFetch(skipped, 123, { fetchOrder: async () => { throw new Error("Must not call"); } });
    assert.equal(result.skipped, reason);
    assert.equal(logs.events().length, 2);
  }
  await assert.rejects(runSinglePrintavoFetch(database(), 123, { fetchOrder: async () => { throw new PrintavoHttpError(secret, 401, secret, secret); } }));
  assert.equal(logs.events().length, 3);
  assert.equal(logs.events().at(-1).origin, "order"); assert.equal(logs.events().at(-1).http_status, 401);
  assert.doesNotMatch(JSON.stringify(logs.lines), new RegExp(`${secret}|lease|order_id`));
});

test("unexpected schedule skips remain visible", t => {
  const logs = capture(t);
  for (const reason of ["disabled", "outside_schedule_or_stale"]) {
    logPrintavoFetch("skipped", { origin: "scheduled", stage: "schedule_validation", skip_reason: reason });
  }
  assert.deepEqual(logs.events().map(event => event.skip_reason), ["disabled", "outside_schedule_or_stale"]);
  assert.equal(logs.lines.every(line => line.level === "info"), true);
});
