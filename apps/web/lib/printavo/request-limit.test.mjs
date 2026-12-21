import assert from "node:assert/strict";
import test from "node:test";
import { createPrintavoRequestGate, PrintavoRequestGateError } from "./request-limit.ts";

test("waiting workers reacquire instead of assuming a future reservation is valid", async () => {
  let now = 0; let calls = 0; const waits = [];
  const gate = createPrintavoRequestGate({ rpc: async () => ({ error: null, data: ++calls < 3 ? { granted: false, wait_ms: 1100 } : { granted: true, wait_ms: 0 } }) }, {
    now: () => now, wait: async ms => { waits.push(ms); now += ms; },
  });
  await gate.acquire(); assert.equal(calls, 3); assert.deepEqual(waits, [1100, 1100]);
});
test("unavailable limiter and excessive wait fail closed", async () => {
  for (const response of [{ error: { code: "42501" }, data: null }, { error: null, data: {} }, { error: null, data: { granted: false, wait_ms: 3600000 } }]) {
    const gate = createPrintavoRequestGate({ rpc: async () => response });
    await assert.rejects(gate.acquire(), PrintavoRequestGateError);
  }
});
test("vendor cooldown is persisted and bounded", async () => {
  const values = [];
  const gate = createPrintavoRequestGate({ rpc: async (_name, args) => { values.push(args.p_cooldown_ms); return { error: null, data: { granted: false, wait_ms: args.p_cooldown_ms } }; } });
  await gate.cooldown(3600000); await gate.cooldown(999999999);
  assert.deepEqual(values, [3600000, 86400000]);
});
