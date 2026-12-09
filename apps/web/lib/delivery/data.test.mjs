import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import { getDeliveryBoard } from "./data.ts";

test("the board handles a nullable single proof and hides completed stops", async () => {
  const date = "2026-12-01";
  const route = { id: "route", driver_name: "Test driver", salesperson_name: null, vehicle_notes: null };
  const stop = (id, onRoute, proof) => ({
    id, source_kind: "task", printavo_order_id: null,
    delivery_routes: onRoute ? { delivery_date: date } : null,
    delivery_proofs: proof, route_position: null,
  });
  const responses = {
    delivery_stops: [
      stop("ready", false, null),
      stop("scheduled", true, null),
      stop("completed", false, { id: "proof-1" }),
      stop("completed-on-route", true, { id: "proof-2" }),
    ],
    delivery_locations: [],
    delivery_routes: [route],
    delivery_requests: [],
  };
  const supabase = createClient("http://delivery.test", "test-publishable-key", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async (input) => {
      const table = new URL(typeof input === "string" ? input : input.url).pathname.split("/").at(-1);
      assert.ok(Object.hasOwn(responses, table), `Unexpected table: ${table}`);
      return Response.json(responses[table]);
    } },
  });

  const board = await getDeliveryBoard(supabase, date);

  assert.equal(board.ok, true);
  assert.deepEqual(board.ready.map(({ id }) => id), ["ready"]);
  assert.deepEqual(board.selected.map(({ id }) => id), ["scheduled"]);
  assert.deepEqual(board.attention, []);
  assert.deepEqual(board.route, route);
});
