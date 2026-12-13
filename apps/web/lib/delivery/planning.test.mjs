import assert from "node:assert/strict";
import test from "node:test";
import { planningDays, revealPlanningDate, shiftDate, tulsaMidnight, historySearchFilter } from "./planning.ts";

test("planning shows the previous day, selected day, and three upcoming days", () => {
  assert.deepEqual(planningDays("2026-12-10"), ["2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"]);
});
test("one-day navigation slides four overlapping dates across a year boundary", () => {
  const date = "2026-12-31";
  assert.deepEqual(planningDays(date), ["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"]);
  assert.deepEqual(planningDays(shiftDate(date, 1)).slice(0, 4), planningDays(date).slice(1));
  assert.deepEqual(planningDays(shiftDate(date, -1)).slice(1), planningDays(date).slice(0, 4));
  assert.equal(shiftDate("2026-12-31", 1), "2027-01-01");
});
test("planning crosses weekends, leap days, and daylight-saving days without gaps", () => {
  assert.deepEqual(planningDays("2028-02-28"), ["2028-02-27", "2028-02-28", "2028-02-29", "2028-03-01", "2028-03-02"]);
  assert.deepEqual(planningDays("2026-03-08"), ["2026-03-07", "2026-03-08", "2026-03-09", "2026-03-10", "2026-03-11"]);
  assert.throws(() => planningDays("invalid"), /valid date/);
});
test("selecting any of the five dates leaves the window in place", () => {
  const start = "2026-12-10";
  const expected = ["2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13", "2026-12-14"];
  for (const selected of expected) {
    assert.deepEqual(planningDays(selected, start), expected);
    assert.equal(revealPlanningDate(selected, start), start);
  }
});
test("single- and five-day paging preserve an offscreen selection across year boundaries", () => {
  const selected = "2026-12-31", start = "2026-12-30";
  for (const step of [-5, -1, 1, 5]) {
    const days = planningDays(selected, shiftDate(start, step));
    assert.equal(days[0], shiftDate(start, step));
    assert.equal(days[4], shiftDate(start, step + 4));
    assert.equal(days.length, 5);
  }
  assert.deepEqual(planningDays(selected, "2027-01-04"), ["2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07", "2027-01-08"]);
});
test("revealing a selected day moves only far enough to include it", () => {
  assert.equal(revealPlanningDate("2026-12-09", "2026-12-10"), "2026-12-09");
  assert.equal(revealPlanningDate("2026-12-15", "2026-12-10"), "2026-12-11");
  assert.equal(revealPlanningDate("2027-01-01", "2026-12-20"), "2026-12-28");
  assert.throws(() => revealPlanningDate("invalid", "2026-12-10"), /valid date/);
  assert.throws(() => planningDays("2026-12-10", "invalid"), /valid date/);
});
test("Tulsa history dates cover the full business day across daylight-saving changes", () => {
  assert.equal(tulsaMidnight("2026-03-08"), "2026-03-08T06:00:00.000Z");
  assert.equal(tulsaMidnight("2026-03-09"), "2026-03-09T05:00:00.000Z");
  assert.equal(tulsaMidnight("2026-11-01"), "2026-11-01T05:00:00.000Z");
  assert.equal(tulsaMidnight("2026-11-02"), "2026-11-02T06:00:00.000Z");
});
test("history search treats wildcard and PostgREST syntax as literal user text", () => {
  const value = historySearchFilter('Acme_50%, "Tulsa"');
  assert.ok(value.includes('Acme\\_50\\%, \\"Tulsa\\"'));
  assert.ok(value.startsWith('customer_name.ilike."%'));
  assert.equal(value.match(/\.ilike\./g).length, 5);
});
