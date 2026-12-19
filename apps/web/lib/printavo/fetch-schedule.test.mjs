import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { buildPrintavoSchedules, printavoFetchConfigSchema, scheduledPrintavoContext } from "./fetch-schedule.ts";

const config = JSON.parse(readFileSync(new URL("../../config/printavo-fetch.json", import.meta.url), "utf8"));
const schedules = buildPrintavoSchedules(config);
function headers(name, at) { return new Headers({ "ce-type": "com.vercel.schedule.v1beta", "ce-vssnamespace": "default", "ce-vssschedulename": name, "ce-vssscheduledat": at }); }
test("generated Vercel schedules match the editable configuration", () => {
  const manifest = JSON.parse(readFileSync(new URL("../../vercel.json", import.meta.url), "utf8"));
  assert.deepEqual(manifest.schedules, schedules);
  for (const schedule of Object.values(schedules)) assert.equal(schedule.timezone, "America/Chicago");
});
test("there are 30 weekday business checks plus midnight, and midnight only on weekends", () => {
  for (let day = 0; day <= 6; day++) {
    const checks = new Set();
    for (const schedule of Object.values(schedules)) {
      const [minute, hours, , , days] = schedule.schedule.split(" ");
      if (days.split(",").includes(String(day))) for (const hour of hours.split(",")) checks.add(Number(hour) * 60 + Number(minute));
    }
    assert.equal(checks.size, day === 0 || day === 6 ? 1 : 31);
    if (day > 0 && day < 6) { assert.equal(checks.has(8 * 60), true); assert.equal(checks.has(17 * 60 + 30), true); assert.equal(checks.has(17 * 60 + 40), false); }
  }
});
test("scheduled context follows Tulsa daylight saving and handles weekend midnight", () => {
  for (const at of ["2026-12-18T14:00:00Z", "2026-07-06T13:00:00Z"]) assert.match(scheduledPrintavoContext(headers("printavo-business-0", at), config, new Date(at)).slot, /T08:00$/);
  const at = "2026-12-19T06:00:00Z";
  assert.equal(scheduledPrintavoContext(headers("printavo-midnight-0", at), config, new Date(at)).slot, "2026-12-19T00:00");
});
test("outside-hours, weekend business, malformed, future and old catch-up deliveries are ignored", () => {
  for (const [name, at] of [["printavo-business-40", "2026-12-18T23:40:00Z"], ["printavo-business-0", "2026-12-19T14:00:00Z"], ["unknown", "2026-12-18T14:00:00Z"]]) assert.equal(scheduledPrintavoContext(headers(name, at), config, new Date(at)), null);
  assert.equal(scheduledPrintavoContext(headers("printavo-business-0", "2026-12-18T14:00:00Z"), config, new Date("2026-12-18T14:17:00Z")), null);
  assert.equal(scheduledPrintavoContext(headers("printavo-business-0", "2026-12-18T14:00:00Z"), config, new Date("2026-12-18T13:00:00Z")), null);
  assert.equal(scheduledPrintavoContext(new Headers(), config), null);
});
test("specific check times can be added without changing worker code", () => {
  const changed = structuredClone(config);
  changed.checks.push({ name: "extra", days: [3], times: ["12:15"] });
  assert.equal(buildPrintavoSchedules(changed)["printavo-extra-15"].schedule, "15 12 * * 3");
  changed.timezone = "Not/AZone";
  assert.equal(printavoFetchConfigSchema.safeParse(changed).success, false);
});
