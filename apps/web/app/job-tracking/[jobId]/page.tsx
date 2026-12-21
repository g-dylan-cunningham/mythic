import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/utils/supabase/server";
import { getTrackingJob } from "@/lib/activity/data";
import { activityTime, searchPage, words } from "@/lib/activity/events";
import { displayDay, displayDeparture } from "@/lib/delivery/planning";
import { ActivityTimeline } from "../activity-timeline";
import { getSavedPrintavoOrders } from "@/lib/delivery/printavo-orders";
import { SavedOrderContext } from "../saved-order-context";
import { getCurrentProfile } from "@/lib/auth/current-profile";
import { canViewOrderDetails } from "@/lib/features/feature-flags";
import { orderDetailHref, deliveryPlanHref } from "@/lib/delivery/order-links";
import styles from "../tracking.module.css";

export default async function JobTrackingDetail({ params, searchParams }: { params: Promise<{ jobId: string }>; searchParams: Promise<{ page?: string }> }) {
  const { jobId } = await params;
  const { profile } = await getCurrentProfile();
  if (!z.uuid().safeParse(jobId).success) notFound();
  const page = searchPage((await searchParams).page);
  const client = await createClient();
  const result = await getTrackingJob(client, jobId, page);
  if (result.error) return <p role="alert" className={styles.notice}>This job’s activity could not be loaded. Refresh and try again.</p>;
  if (!result.data) notFound();
  const { job, events, count } = result.data;
  // Context uses the existing internal-only delivery projection, never raw
  // Printavo payloads. It isn't a new invoice-wide event or live vendor fetch.
  const saved = job.printavo_order_id ? await getSavedPrintavoOrders(client, job.printavo_order_id) : null;
  return <>
    <Link className={styles.link} href="/job-tracking">← Find another job</Link>
    {job.printavo_order_id && canViewOrderDetails(profile) ? <p><Link className={styles.link} href={orderDetailHref(job.printavo_order_id)}>Open order #{job.visual_id || job.printavo_order_id} →</Link></p> : null}
    <header className={styles.header}><div><p className={styles.eyebrow}>Delivery Tracking / Delivery progress</p><h1>{job.overview}</h1><p className={styles.muted}>{job.customer_name}{job.visual_id ? ` · Invoice #${job.visual_id}` : ""}</p><span className={styles.badge} data-status={job.status}>{words(job.status)}</span></div></header>
    <section className={styles.summary} aria-label="Current delivery status">
      <article className={styles.panel}><h2>Destination</h2><p>{job.address || "Checklist task · no destination"}</p>{job.zone ? <p className={styles.muted}>Zone {job.zone}</p> : null}{job.address_error ? <p>{job.address_error}</p> : null}{job.contact_name || job.contact_phone ? <p className={styles.muted}>Contact: {job.contact_name} {job.contact_phone}</p> : null}</article>
      <article className={styles.panel}><h2>Assigned run</h2><p>{job.run_name || "Unscheduled"}</p>{job.delivery_date && job.departure_time ? <p>{displayDay(job.delivery_date)} · {displayDeparture(job.departure_time)} Tulsa time</p> : null}<p className={styles.muted}>{job.driver_name || "Driver unassigned"}</p>{job.route_id && job.delivery_date ? <Link className={styles.link} href={deliveryPlanHref(job.delivery_date,job.route_id,job.id)}>Open assigned run →</Link> : null}{job.carton_count !== null && job.carton_count !== undefined ? <p className={styles.muted}>{job.carton_count} cartons</p> : null}{job.time_window ? <p className={styles.muted}>{job.time_window}</p> : null}</article>
      <article className={styles.panel}><h2>{job.delivered_at ? "Completion" : "Current progress"}</h2>{job.delivered_at ? <><p>{activityTime(job.delivered_at)} Tulsa time</p><p className={styles.muted}>{job.delivery_person_name || "Completed by not recorded"}{job.recipient_name ? ` · Received by ${job.recipient_name}` : ""}</p>{job.completion_notes ? <p>{job.completion_notes}</p> : null}{job.has_proof_media && job.proof_id ? <Link className={styles.link} href={`/delivery-planning/history/${job.proof_id}`}>View delivery proof ↗</Link> : null}</> : <><p>{words(job.status)}</p><p className={styles.muted}>Latest job update: {activityTime(job.updated_at)} Tulsa time</p></>}</article>
    </section>
    {saved ? <SavedOrderContext order={saved.orders[0] || null} available={saved.ok} /> : null}
    {job.driver_instructions ? <p className={styles.notice}>Driver instructions: {job.driver_instructions}</p> : null}
    <div className={styles.activityIntro}><h2>Job activity</h2><span className={styles.timezoneNote}>Tulsa time · Newest first</span></div>
    <p className={styles.activityScope}>Delivery activity for this job, including related run changes. Events from the same action appear together. Earlier history may be incomplete.</p>
    {events.length ? <ActivityTimeline events={events} /> : <p className={styles.empty}>{page > 1 ? "No events on this page." : "No detailed events have been recorded for this job yet. New changes will appear here."}</p>}
    <nav className={styles.pagination} aria-label="Job activity pages">{page > 1 ? <Link className={styles.button} href={`?page=${page - 1}`}>← Newer activity</Link> : <span />}<span>{count} {count === 1 ? "event" : "events"} · Page {page}</span>{page * 25 < count ? <Link className={styles.button} href={`?page=${page + 1}`}>Older activity →</Link> : null}</nav>
    {count > 25 ? <p className={styles.activityScope}>25 event records per page. An action’s related events may continue on another page.</p> : null}
  </>;
}
