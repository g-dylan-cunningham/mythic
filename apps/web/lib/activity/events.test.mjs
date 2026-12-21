import assert from "node:assert/strict";
import test from "node:test";
import { activityEventSchema, displayValue, eventActor, eventLabel, activityTime, activityClock, activityExactTime, activityDate, activityDayLabel, groupActivity, actorKind, activitySource, eventSummary, activityField, activityValue } from "./events.ts";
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

test("Tulsa dates and clocks observe midnight, daylight saving, and exact timezone labels", () => {
  assert.match(activityTime('2026-07-01T12:30:00Z'), /7:30 AM/);
  assert.match(activityTime('2026-12-01T12:30:00Z'), /6:30 AM/);
  assert.match(activityClock('2026-07-01T12:30:00Z'), /7:30 AM CDT/);
  assert.match(activityExactTime('2026-12-01T12:30:09Z'), /6:30:09 AM CST/);
  assert.equal(activityDate('2026-10-24'), 'Oct 24, 2026');
  assert.equal(activityDate('2026-10-24T00:30:00Z'), 'Oct 23, 2026');
  assert.equal(activityDate('not-a-date'), 'Not recorded');
  assert.equal(activityDayLabel('2026-12-12', new Date('2026-12-13T05:30:00Z')), 'Today');
  assert.equal(activityDayLabel('2026-12-11', new Date('2026-12-13T05:30:00Z')), 'Yesterday');
});
test("timeline groups only adjacent explicit action IDs within a Tulsa day", () => {
  const grouped='fc000000-0000-4000-8000-000000000010';
  const records=[
    {...event,id:'1',created_at:'2026-12-13T06:02:00Z',group_id:grouped},
    {...event,id:'2',created_at:'2026-12-13T06:01:00Z',group_id:grouped,actor_type:'system'},
    {...event,id:'3',created_at:'2026-12-13T06:00:30Z',group_id:null},
    {...event,id:'4',created_at:'2026-12-13T06:00:20Z',group_id:null},
    {...event,id:'5',created_at:'2026-12-13T05:59:00Z',group_id:grouped},
  ];
  const days=groupActivity(records);
  assert.deepEqual(days.map(day=>day.date),['2026-12-13','2026-12-12']);
  assert.deepEqual(days[0].groups.map(group=>group.events.map(e=>e.id)),[['1','2'],['3'],['4']]);
  assert.deepEqual(days[1].groups[0].events.map(e=>e.id),['5']);
  assert.equal(groupActivity([records[1]])[0].groups[0].events.length,1,'A paginated group remains a partial group');
  assert.deepEqual(groupActivity([]),[]);
});
test("automated actor and initiator remain distinct and business summaries retain context", () => {
  const automatic={...event,actor_type:'system',metadata:{actor_name:'Allison',initiator_name:'Allison'}};
  assert.equal(eventActor(automatic),'System');assert.equal(actorKind(automatic),'Automated');
  assert.equal(eventActor({...automatic,actor_type:'integration'}),'Integration');
  assert.equal(actorKind({...event,actor_type:'unknown'}),'Actor not recorded');
  assert.equal(activitySource('driver_checklist'),'Driver Checklist');
  assert.equal(eventSummary({...event,action:'delivery.job_moved',metadata:{previous_run_label:'Morning',next_run_label:'Afternoon'}}),'Moved from Morning to Afternoon.');
  assert.equal(eventSummary({...event,action:'delivery.run_updated',metadata:{changes:{driver_name:{before:null,after:'Jordan'}}}}),"Assigned Jordan as the run's driver.");
  assert.equal(activityField('round_trip_minutes'),'Estimated round-trip drive');
  assert.equal(activityValue('round_trip_minutes',12),'12 min');
  assert.equal(activityValue('round_trip_miles',3.4),'3.4 mi');
});

test("Printavo activity preserves calendar due dates and zero payment amounts", () => {
  assert.equal(activityValue("due_date", "2026-12-24T00:00:00.000+14:00"), "Dec 24, 2026");
  assert.equal(activityValue("amount_outstanding", 0), "$0.00");
  assert.equal(activityValue("amount_paid", "12.50"), "$12.50");
  assert.equal(activityValue("amount_paid", null), "Not set");
});


test("fetch summaries with missing or null changes remain readable; field nulls survive", () => {
  for (const changes of [undefined, null]) {
    const parsed = activityEventSchema.parse({ ...event, action: "printavo.fetch_completed", metadata: { changes } });
    assert.equal(parsed.metadata.changes, undefined);
  }
  const parsed = activityEventSchema.parse({ ...event, metadata: { changes: { status_name: { before: null, after: "Ready" } } } });
  assert.equal(parsed.metadata.changes.status_name.before, null);
});
