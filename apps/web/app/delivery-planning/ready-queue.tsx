import Link from "next/link";
import type { DeliveryStop } from "@/lib/delivery/data";
import { canArchiveStop } from "@/lib/delivery/policy";
import { ReadyStopRow } from "./ready-stop-row";
import { StopDetails } from "./stop-card";
import styles from "./delivery-desk.module.css";

function ReadyJobs({ stops, date, today }: { stops: DeliveryStop[]; date: string; today: string }) {
  return stops.map((stop) => <ReadyStopRow key={stop.id} date={date} today={today} stop={{
    id: stop.id, overview: stop.overview, address: stop.address, place_id: stop.place_id,
    zone: stop.zone, stop_type: stop.stop_type, salesperson_name: stop.salesperson_name,
    address_error: stop.address_error, round_trip_miles: stop.round_trip_miles, round_trip_minutes: stop.round_trip_minutes,
    other_details: stop.other_details, contact_name: stop.contact_name,
    driver_instructions: stop.driver_instructions,
    scheduled: stop.delivery_routes?.delivery_date || null, canDelete: canArchiveStop(stop),
    requiresAddress: stop.source_kind === "printavo" || stop.stop_type === "delivery",
  }}><StopDetails stop={stop} date={date} queue="ready" modal /></ReadyStopRow>);
}

export function ReadyQueue({ stops, date, today }: { stops: DeliveryStop[]; date: string; today: string }) {
  const unscheduled: DeliveryStop[] = [];
  const runs = new Map<string, DeliveryStop[]>();
  for (const stop of stops) {
    const scheduled = stop.delivery_routes?.delivery_date;
    if (!scheduled) {
      unscheduled.push(stop);
      continue;
    }
    const run = runs.get(scheduled);
    if (run) run.push(stop);
    else runs.set(scheduled, [stop]);
  }
  const dateFormatter = new Intl.DateTimeFormat("en-US", {
    weekday: "short", month: "long", day: "numeric", year: "numeric", timeZone: "UTC",
  });

  return <>
    {unscheduled.length ? <section aria-label="Unscheduled jobs">
      <div className={styles.readyGroupHeading}><h3>Unscheduled</h3><span>{unscheduled.length} {unscheduled.length === 1 ? "stop" : "stops"}</span></div>
      <ReadyJobs stops={unscheduled} date={date} today={today} />
    </section> : null}
    {Array.from(runs).sort(([a], [b]) => a.localeCompare(b)).map(([scheduled, run]) => (
      <details key={scheduled} className={styles.readyRun} open={scheduled === today}>
        <summary className={styles.readyRunSummary}>
          <svg className={styles.readyRunChevron} width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="m6 3 5 5-5 5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>
          <span className={styles.readyRunDate}><time dateTime={scheduled}>{dateFormatter.format(new Date(`${scheduled}T12:00:00Z`))}</time>{scheduled === today ? <span className={styles.readyRunToday}>Today</span> : scheduled < today ? <span className={styles.readyRunMissed}>Missed</span> : null}</span>
          <span className={styles.readyRunCount}>{run.length} {run.length === 1 ? "stop" : "stops"}</span>
        </summary>
        <div className={styles.readyRunToolbar}>
          <span>{scheduled === date ? "Currently selected run" : "One delivery run"}</span>
          <Link href={`/delivery-planning?date=${scheduled}`} aria-label={`View run for ${scheduled}`}>View run <span aria-hidden="true">↗</span></Link>
        </div>
        <ReadyJobs stops={run} date={date} today={today} />
      </details>
    ))}
  </>;
}
