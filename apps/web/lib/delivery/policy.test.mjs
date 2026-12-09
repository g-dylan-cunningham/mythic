import assert from "node:assert/strict";
import test from "node:test";
import { businessDate, canArchiveStop, classifyRoundTrip, directionsUrl, isDate, nextRouteDate, roundTripEstimate } from "./policy.ts";

test("zone classification requires both inclusive rounded limits", () => {
  for (const [miles, minutes, expected] of [[8,20,"A"],[8.1,20,"B"],[8,21,"B"],[18,35,"B"],[18.1,35,"C"],[30,55,"C"],[30.1,55,"Outside"],[30,56,"Outside"]]) {
    assert.equal(classifyRoundTrip(miles, minutes), expected);
  }
  assert.deepEqual(roundTripEstimate(4 * 1609.344, 600), { miles: 8, minutes: 20, zone: "A", fee: "$25" });
  assert.equal(roundTripEstimate(0, 0).minutes, 1);
  assert.throws(() => roundTripEstimate(NaN, 100));
});

test("operational dates use Tulsa across midnight and daylight saving", () => {
  assert.equal(businessDate(new Date("2026-07-01T04:30:00Z")), "2026-06-30");
  assert.equal(businessDate(new Date("2026-12-01T05:30:00Z")), "2026-11-30");
  assert.equal(isDate("2026-02-30"), false);
  assert.equal(isDate("2028-02-29"), true);
});

test("directions include only mapped stops and encode punctuation", () => {
  assert.equal(directionsUrl(["", "  "]), null);
  const url = new URL(directionsUrl(["", "123 A & B St, Tulsa", "456 C St"]));
  assert.equal(url.searchParams.get("waypoints"), "123 A & B St, Tulsa|456 C St");
  assert.equal(url.searchParams.get("origin"), url.searchParams.get("destination"));
});

test("route shortcuts include today and cross month, year and leap-day boundaries", () => {
  assert.equal(nextRouteDate("2026-12-01", 2), "2026-12-01");
  assert.equal(nextRouteDate("2026-12-04", 5), "2026-12-04");
  assert.equal(nextRouteDate("2026-12-05", 2), "2026-12-08");
  assert.equal(nextRouteDate("2026-12-31", 5), "2027-01-01");
  assert.equal(nextRouteDate("2028-02-28", 2), "2028-02-29");
  assert.throws(() => nextRouteDate("2026-02-30", 2));
});

test("only unfinished manual stops and tasks can be deleted from the board", () => {
  for (const source_kind of ["manual", "task"]) {
    assert.equal(canArchiveStop({ source_kind, delivery_proofs: null }), true);
    assert.equal(canArchiveStop({ source_kind, delivery_proofs: { id: "proof" } }), false);
  }
  assert.equal(canArchiveStop({ source_kind: "printavo", delivery_proofs: null }), false);
});
