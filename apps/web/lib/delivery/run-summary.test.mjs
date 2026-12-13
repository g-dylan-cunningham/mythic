import assert from "node:assert/strict";
import test from "node:test";
import { compareRunStops, drivingDuration, runDestinations } from "./run-summary.ts";
const mapped = (place_id = "place-one") => ({ source_kind: "task", stop_type: "delivery", address: "123 Main St, Tulsa, OK 74103", place_id, zone: "A", address_error: null, round_trip_minutes: 10, round_trip_miles: 3 });
test("run estimate requires all driving destinations, retaining jobs at the same place", () => {
  assert.deepEqual(runDestinations([mapped(), mapped()]), { kind: "destinations", placeIds: ["place-one", "place-one"] });
  assert.deepEqual(runDestinations([mapped(), { ...mapped(), place_id: null }]), { kind: "unverified", count: 1 });
  assert.deepEqual(runDestinations([{ ...mapped(), address: null }]), { kind: "unverified", count: 1 });
  assert.deepEqual(runDestinations([{ ...mapped(), stop_type: "errand", address: null }]), { kind: "none" });
  assert.deepEqual(runDestinations(Array.from({ length: 26 }, () => mapped())), { kind: "limit" });
});
test("run ordering preserves explicit positions then creation order and stable ties", () => {
  const jobs = [{ id: "b", route_position: null, created_at: "2026-12-11" }, { id: "c", route_position: 0, created_at: "2026-12-12" }, { id: "a", route_position: null, created_at: "2026-12-10" }];
  assert.deepEqual(jobs.sort(compareRunStops).map(job => job.id), ["c", "a", "b"]);
});
test("driving totals display minutes and hours without losing the remainder", () => {
  assert.equal(drivingDuration(25), "25 min"); assert.equal(drivingDuration(60), "1 hr"); assert.equal(drivingDuration(85), "1 hr 25 min");
});
