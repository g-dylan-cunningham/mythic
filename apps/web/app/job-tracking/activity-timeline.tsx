import Link from "next/link";
import { activityTime, displayValue, eventActor, eventLabel, words, type ActivityEvent } from "@/lib/activity/events";
import styles from "./tracking.module.css";

const hiddenFields = new Set(["place_id", "route_id", "driver_profile_id", "salesperson_profile_id"]);
export function ActivityTimeline({ events, audit = false }: { events: ActivityEvent[]; audit?: boolean }) {
  return <ol className={styles.timeline}>{events.map(event => {
    const changes = Object.entries(event.metadata.changes || {}).filter(([field]) => !hiddenFields.has(field));
    return <li key={event.id} className={styles.event}>
      <h3>{eventLabel(event.action)}</h3>
      {(audit || event.action.startsWith("delivery.run_")) && event.metadata.label ? <p><strong>{event.metadata.label}</strong>{event.metadata.job_id ? <> · <Link className={styles.link} href={`/job-tracking/${event.metadata.job_id}`}>Open job</Link></> : null}</p> : null}
      <p className={styles.muted}>{eventActor(event)} · <time dateTime={event.created_at}>{activityTime(event.created_at)}</time>{event.metadata.initiator_name ? ` · Initiated by ${event.metadata.initiator_name}` : ""}</p>
      {event.metadata.previous_run_label !== event.metadata.next_run_label ? <p>{event.metadata.previous_run_label || "Unscheduled"} → {event.metadata.next_run_label || "Unscheduled"}</p> : null}
      {event.metadata.reason ? <p>{event.metadata.reason}</p> : null}
      <div className={styles.source}><span>{event.source_surface === "unknown" ? "Source not recorded" : words(event.source_surface)}</span>{audit ? <><span>{event.domain || "Legacy / unclassified"}</span>{event.related_domains.map(domain => <span key={domain}>{domain}</span>)}<span>{event.actor_type}</span></> : null}</div>
      {changes.length ? <details><summary>View {changes.length === 1 ? "change" : `${changes.length} changes`}</summary><dl className={styles.changes}>{changes.map(([field, change]) => <div key={field} className={styles.change}><dt>{words(field)}</dt><dd>{displayValue(change.before)} → {displayValue(change.after)}</dd></div>)}</dl></details> : null}
      {audit && event.group_id ? <details><summary>Action group</summary><p className={styles.muted}>{event.group_id}</p><p className={styles.muted}>Related effects share this ID. A group can affect several jobs.</p></details> : null}
    </li>;
  })}</ol>;
}
