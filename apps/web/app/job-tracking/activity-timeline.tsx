import Link from "next/link";
import { activityClock, activityDate, activityDayLabel, activityExactTime, activityField, activitySource, activityValue, words, actorKind, eventActor, eventLabel, eventSummary, groupActivity, type ActivityEvent } from "@/lib/activity/events";
import styles from "./tracking.module.css";

const hiddenFields = new Set(["place_id", "route_id", "driver_profile_id", "salesperson_profile_id"]);
function ActivityRecord({ event, audit }: { event: ActivityEvent; audit: boolean }) {
  const changes = Object.entries(event.metadata.changes || {}).filter(([field]) => !hiddenFields.has(field));
  const summary = eventSummary(event);
  return <article className={styles.activityRecord}>
    <header className={styles.eventHeader}>
      <time className={styles.eventTime} dateTime={event.created_at} title={`${activityExactTime(event.created_at)} · Tulsa time`} aria-label={activityExactTime(event.created_at)}>{activityClock(event.created_at)}</time>
      <div className={styles.eventIdentity}><strong>{eventActor(event)}</strong><span className={styles.actorBadge} data-kind={event.actor_type}>{actorKind(event)}</span>{event.metadata.initiator_name ? <span className={styles.initiator}>Initiated by {event.metadata.initiator_name}</span> : null}</div>
    </header>
    <h3>{eventLabel(event.action)}</h3>
    {summary ? <p className={styles.eventSummary}>{summary}</p> : null}
    {(audit || event.action.startsWith("delivery.run_")) && event.metadata.label ? <p><strong>{event.metadata.label}</strong>{event.metadata.job_id ? <> · <Link className={styles.link} href={`/job-tracking/${event.metadata.job_id}`}>Open job</Link></> : null}</p> : null}
    {event.metadata.reason ? <p className={styles.eventReason}>{event.metadata.reason}</p> : null}
    <div className={styles.source}>{event.category ? <span>{words(event.category)}</span> : null}<span>{activitySource(event.source_surface)}</span>{audit ? <><span>{event.domain || "Legacy / unclassified"}</span>{event.related_domains.map(domain => <span key={domain}>{domain}</span>)}</> : null}</div>
    {changes.length ? <details><summary>View {changes.length === 1 ? "change" : `${changes.length} changes`}</summary><dl className={styles.changes}>{changes.map(([field, change]) => <div key={field} className={styles.change}><dt>{activityField(field)}</dt><dd><span className={styles.previousValue}>{activityValue(field, change.before)}</span><span className={styles.changeArrow} aria-label="changed to"> → </span>{activityValue(field, change.after)}</dd></div>)}</dl></details> : null}
    {audit && event.group_id ? <details><summary>Action reference</summary><p className={styles.muted}>{event.group_id}</p></details> : null}
  </article>;
}

export function ActivityTimeline({ events, audit = false, now = new Date() }: { events: ActivityEvent[]; audit?: boolean; now?: Date }) {
  return <div className={styles.activityDays}>{groupActivity(events).map(day => <section key={day.date} className={styles.activityDay} aria-label={`Activity on ${activityDate(day.date)}`}>
    <h3 className={styles.dayHeading}><span>{activityDayLabel(day.date, now)}</span><time dateTime={day.date}>{activityDate(day.date)}</time></h3>
    <ol className={styles.timeline}>{day.groups.map(group => <li key={group.key} className={styles.event}>
      {group.events.length > 1 ? <p className={styles.actionGroupLabel}>{group.events.length} related events · Same action</p> : null}
      {group.events.map(event => <ActivityRecord key={event.id} event={event} audit={audit} />)}
    </li>)}</ol>
  </section>)}</div>;
}
