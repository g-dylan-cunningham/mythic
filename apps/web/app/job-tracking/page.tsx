import Link from "next/link";
import { createClient } from "@/utils/supabase/server";
import { getTrackingJobs } from "@/lib/activity/data";
import { activityTime, JOB_STATUSES, searchPage, words } from "@/lib/activity/events";
import { displayDay, displayDeparture } from "@/lib/delivery/planning";
import styles from "./tracking.module.css";

export default async function JobTracking({ searchParams }: { searchParams: Promise<{ q?: string; state?: string; page?: string }> }) {
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 150) : "";
  const state = JOB_STATUSES.find(state => state === params.state) || "";
  const page = searchPage(params.page);
  const result = await getTrackingJobs(await createClient(), q, state, page);
  const pageUrl = (value: number) => `/job-tracking?${new URLSearchParams({ q, state, page: String(value) })}`;
  return <>
    <header className={styles.header}><div><p className={styles.eyebrow}>Mythic / Job Tracking</p><h1>Find a job. Follow its progress.</h1><p className={styles.muted}>Look up active, completed, and archived delivery work by customer, invoice, job name, or address.</p><p className={styles.muted}>Currently shows delivery progress. Production and task tracking will be connected later.</p></div></header>
    <form className={styles.filters}><label>Find a delivery job<input type="search" name="q" maxLength={150} defaultValue={q} placeholder="Customer, invoice, job, or address" /></label><label>Delivery status<select name="state" defaultValue={state}><option value="">All statuses</option>{JOB_STATUSES.map(status => <option key={status} value={status}>{words(status)}</option>)}</select></label><button className={styles.primary}>Find jobs</button><Link className={styles.link} href="/job-tracking">Clear filters</Link></form>
    {!result ? <p role="alert" className={styles.notice}>Job tracking could not be loaded. Check that this environment has the audit activity migration, then refresh.</p> : <>
      <p className={styles.count}>{result.count} matching {result.count === 1 ? "job" : "jobs"} · Page {page}</p>
      <section className={styles.cards} aria-label="Matching delivery jobs">{result.jobs.length ? result.jobs.map(job => <article key={job.id} className={styles.card}><div><span className={styles.badge} data-status={job.status}>{words(job.status)}</span><h2><Link href={`/job-tracking/${job.id}`}>{job.overview}</Link></h2>{job.visual_id ? <p className={styles.muted}>Invoice #{job.visual_id}</p> : null}{job.customer_name ? <p>{job.customer_name}</p> : null}<p className={styles.muted}>{job.address || "Checklist task · no destination"}</p>{job.run_name && job.delivery_date && job.departure_time ? <p className={styles.muted}>{job.run_name} · {displayDay(job.delivery_date)} · {displayDeparture(job.departure_time)} Tulsa time · {job.driver_name || "Driver unassigned"}</p> : null}<p className={styles.muted}>Latest record update: {activityTime(job.updated_at)} Phoenix time</p></div><Link className={styles.button} href={`/job-tracking/${job.id}`}>View status & activity →</Link></article>) : <p className={styles.empty}>No jobs match these filters. Try the invoice number or a different customer name.</p>}</section>
      <nav className={styles.pagination} aria-label="Job result pages">{page > 1 ? <Link className={styles.button} href={pageUrl(page - 1)}>← Previous</Link> : <span />}{page * 25 < result.count ? <Link className={styles.button} href={pageUrl(page + 1)}>Next →</Link> : null}</nav>
    </>}
  </>;
}
