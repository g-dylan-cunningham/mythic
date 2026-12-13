import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import { getDeliveryBoard } from "./data.ts";
import { businessDate } from "./policy.ts";

test("the board handles a nullable single proof and hides completed stops", async () => {
  const date = "2026-12-01";
  const route = { id: "route", delivery_date: date, run_name: "Morning run", departure_time: "10:00:00", driver_name: "Test driver", salesperson_name: null, vehicle_notes: null };
  const stop = (id, onRoute, proof) => ({
    id, source_kind: "task", printavo_order_id: null,
    route_id: onRoute ? route.id : null, delivery_routes: onRoute ? route : null,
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

test("two departures on one date remain distinct and neither becomes unscheduled", async () => {
  const date = "2099-12-11";
  const runs = ["morning", "afternoon"].map(id => ({ id, delivery_date: date, run_name: id, departure_time: id === "morning" ? "10:00:00" : "13:00:00" }));
  const rows = runs.map(run => ({ id: `job-${run.id}`, source_kind: "task", stop_type: "errand", address: null, route_id: run.id, delivery_routes: run, delivery_proofs: null }));
  const supabase = createClient("http://delivery.test", "test-key", { auth: { persistSession: false }, global: { fetch: async input => {
    const url = new URL(typeof input === "string" ? input : input.url);
    const table = url.pathname.split("/").at(-1);
    return Response.json(table === "delivery_routes" ? runs : table === "delivery_stops" ? rows : []);
  } } });
  const board = await getDeliveryBoard(supabase, date, "afternoon");
  assert.equal(board.route.id, "afternoon");
  assert.deepEqual(board.selected.map(job => job.id), ["job-afternoon"]);
  assert.deepEqual(board.ready, []);
  assert.equal(board.visibleRuns.length, 2);
  const stale = await getDeliveryBoard(supabase, date, "missing-run");
  assert.equal(stale.route, null, "A stale run link must never select a different departure");
});

test("the rolling window loads completed manifests across Sunday and retains later move targets", async () => {
  const date = "2099-12-13"; // Sunday; next three days cross the old week boundary.
  const runs = ["2099-12-12", date, "2099-12-14", "2099-12-15", "2099-12-16", "2100-01-01"].map((day, index) => ({ id: `run-${index}`, delivery_date: day }));
  const requests = [];
  const supabase = createClient("http://delivery.test", "test-key", { auth: { persistSession: false }, global: { fetch: async input => {
    const url = new URL(typeof input === "string" ? input : input.url);
    requests.push(url);
    const table = url.pathname.split("/").at(-1);
    if (table === "delivery_routes") return Response.json(runs);
    if (table === "delivery_stops" && url.searchParams.has("route_id")) {
      return Response.json(runs.slice(0, 5).map(run => ({ id: `completed-${run.id}`, source_kind: "task", route_id: run.id, delivery_proofs: { id: `proof-${run.id}` } })));
    }
    return Response.json([]);
  } } });
  const board = await getDeliveryBoard(supabase, date);
  assert.equal(board.ok, true);
  assert.deepEqual(board.days, ["2099-12-12", date, "2099-12-14", "2099-12-15", "2099-12-16"]);
  assert.equal(board.allStops.length, 5, "Completed jobs must remain visible in every day's manifest");
  assert.equal(board.routes.length, 6, "Moving jobs to later dates must still work");
  const routesRequest = requests.find(url => url.pathname.endsWith("delivery_routes"));
  assert.equal(routesRequest.searchParams.get("delivery_date"), `gte.${businessDate()}`);
  const manifestRequest = requests.find(url => url.searchParams.has("route_id"));
  assert.equal(manifestRequest.searchParams.get("route_id"), "in.(run-0,run-1,run-2,run-3,run-4)");
});

for (const date of ["2001-01-01", "2100-01-01"]) {
  test(`an offscreen selected day (${date}) retains its completed manifest independently of paging`, async () => {
    const start = "2099-12-10";
    const runs = [{ id: "selected-run", delivery_date: date }, { id: "visible-run", delivery_date: start }, { id: "later-target", delivery_date: "2100-02-01" }];
    const requests = [];
    const supabase = createClient("http://delivery.test", "test-key", { auth: { persistSession: false }, global: { fetch: async input => {
      const url = new URL(typeof input === "string" ? input : input.url);
      requests.push(url);
      const table = url.pathname.split("/").at(-1);
      if (table === "delivery_routes") {
        const firstDate = url.searchParams.get("delivery_date").slice(4);
        return Response.json(runs.filter(run => run.delivery_date >= firstDate));
      }
      if (table === "delivery_stops" && url.searchParams.has("route_id")) {
        const included = url.searchParams.get("route_id");
        return Response.json(runs.filter(run => included.includes(run.id)).map(run => ({ id: `job-${run.id}`, route_id: run.id, source_kind: "task", delivery_proofs: { id: `proof-${run.id}` } })));
      }
      return Response.json([]);
    } } });
    const board = await getDeliveryBoard(supabase, date, "selected-run", start);
    assert.equal(board.ok, true);
    assert.equal(board.days[0], start);
    assert.equal(board.route.id, "selected-run");
    assert.deepEqual(board.visibleRuns.map(run => run.id), ["visible-run"]);
    assert.deepEqual(board.selectedAll.map(job => job.id), ["job-selected-run"]);
    assert.equal(board.allStops.length, 2, "Both selected and visible manifests are loaded");
    assert.equal(board.routes.length, 3, "Other dates remain available as move targets");
    const manifestRequest = requests.find(url => url.searchParams.has("route_id"));
    assert.equal(manifestRequest.searchParams.get("route_id"), "in.(selected-run,visible-run)");
  });
}
