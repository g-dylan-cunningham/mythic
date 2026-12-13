import assert from "node:assert/strict";
import test from "node:test";
import { activityEventSchema, displayValue, eventActor, eventLabel } from "./events.ts";
const event = { id: "fc000000-0000-4000-8000-000000000001", created_at: "2026-12-10T12:00:00Z", action: "delivery.job_loaded", source_surface: "driver_checklist", actor_type: "human", group_id: null, domain: "delivery", related_domains: ["apparel"], metadata: { actor_name: "Allison", changes: { loaded: { before: false, after: true } } } };
test("timeline accepts multidomain events and retains meaningful before/after values", () => {
  const parsed = activityEventSchema.parse(event);
  assert.deepEqual(parsed.related_domains, ["apparel"]);
  assert.deepEqual(parsed.metadata.changes.loaded, { before: false, after: true });
  assert.equal(eventLabel(parsed.action), "Marked loaded");
});
test("automated effects are shown as System rather than attributed to an employee", () => {
  assert.equal(eventActor(event), "Allison");
  assert.equal(eventActor({ ...event, actor_type: "system" }), "System");
  assert.equal(eventActor({ ...event, actor_type: "unknown", metadata: {} }), "Unknown actor");
});
test("timeline distinguishes empty, false and zero values", () => {
  assert.equal(displayValue(false), "No");
  assert.equal(displayValue(0), "0");
  assert.equal(displayValue(null), "Not set");
});
