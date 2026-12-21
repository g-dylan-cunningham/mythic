import Link from "next/link";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getCurrentProfile } from "@/lib/auth/current-profile";
import { canAccessFeature } from "@/lib/features/feature-flags";
import { createClient } from "@/utils/supabase/server";
import { getAuditReview } from "@/lib/activity/data";
import { ACTIVITY_DOMAINS, ACTIVITY_SOURCES, searchPage, words } from "@/lib/activity/events";
import { isDate } from "@/lib/delivery/policy";
import { shiftDate, tulsaMidnight } from "@/lib/delivery/planning";
import { ActivityTimeline } from "../job-tracking/activity-timeline";
import styles from "../job-tracking/tracking.module.css";
export const metadata = { title: "Audit Review · Mythic", robots: { index: false, follow: false } };

export default async function AuditReview({ searchParams }: { searchParams: Promise<{ q?: string; actor?: string; domain?: string; source?: string; from?: string; to?: string; page?: string }> }) {
  const { profile } = await getCurrentProfile();
  if (!canAccessFeature(profile, "auditReview")) redirect("/dashboard");
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 150) : "";
  const actor = z.uuid().safeParse(params.actor).success ? params.actor! : "";
  const domain = ACTIVITY_DOMAINS.find(value => value === params.domain) || "";
  const source = [...ACTIVITY_SOURCES, "unknown"].find(value => value === params.source) || "";
  const from = typeof params.from === "string" && isDate(params.from) ? params.from : "";
  const to = typeof params.to === "string" && isDate(params.to) ? params.to : "";
  const invalidRange = !!(from && to && from > to);
  const page = searchPage(params.page);
  const client = await createClient();
  const [result, people] = await Promise.all([
    invalidRange ? Promise.resolve(null) : getAuditReview(client, { q, actor, domain, source, from: from ? tulsaMidnight(from) : null, to: to ? tulsaMidnight(shiftDate(to, 1)) : null, page }),
    client.from("profiles").select("id,full_name,is_active").in("role", ["owner", "admin", "staff"]).order("full_name"),
  ]);
  const pageUrl = (value: number) => `/audit-review?${new URLSearchParams({ q, actor, domain, source, from, to, page: String(value) })}`;
  return <main className={styles.shell}><div className={styles.container}>
    <header className={styles.header}><div><p className={styles.eyebrow}>Mythic / Owner & admin</p><h1>Audit Review</h1><p className={styles.muted}>Review recorded changes by employee, business area, and source. This view covers instrumented actions; delivery has detailed events from this upgrade forward.</p><p className={styles.muted}>Task-management integration and team activity summaries are planned. Times and date filters use Tulsa time.</p></div><Link className={styles.button} href="/job-tracking">Find a job →</Link></header>
    <form className={`${styles.filters} ${styles.auditFilters}`}>
      <label>Search activity<input type="search" name="q" maxLength={150} defaultValue={q} placeholder="Job, action, employee, or record ID" /></label>
      <label>Employee<select name="actor" defaultValue={actor}><option value="">All actors, including system</option>{people.data?.map(person => <option key={person.id} value={person.id}>{person.full_name || "Unnamed employee"}{!person.is_active ? " (inactive)" : ""}</option>)}</select></label>
      <label>Business area<select name="domain" defaultValue={domain}><option value="">All areas</option>{ACTIVITY_DOMAINS.map(value => <option key={value} value={value}>{words(value)}</option>)}</select></label>
      <label>Source<select name="source" defaultValue={source}><option value="">All sources</option>{[...ACTIVITY_SOURCES, "unknown"].map(value => <option key={value} value={value}>{value === "unknown" ? "Source not recorded" : words(value)}</option>)}</select></label>
      <label>From<input name="from" type="date" defaultValue={from} /></label><label>Through<input name="to" type="date" defaultValue={to} /></label>
      <button className={styles.primary}>Review activity</button><Link className={styles.link} href="/audit-review">Clear filters</Link>
    </form>
    {people.error ? <p role="alert" className={styles.notice}>Employee filters could not be loaded. Refresh to retry.</p> : null}
    {invalidRange ? <p role="alert" className={styles.notice}>Choose a start date on or before the end date.</p> : !result ? <p role="alert" className={styles.notice}>Audit activity could not be loaded. Refresh to retry; if the problem continues, contact an administrator.</p> : <>
      <p className={styles.count}>{result.count} matching event records · Page {page}. Related effects share an action group; event counts do not measure time worked.</p>
      {result.events.length ? <ActivityTimeline events={result.events} audit /> : <p className={styles.empty}>No recorded events match these filters.</p>}
      {result.count > 25 ? <p className={styles.activityScope}>Related events are grouped within each page; an action may continue on another page.</p> : null}
      <nav className={styles.pagination} aria-label="Audit activity pages">{page > 1 ? <Link className={styles.button} href={pageUrl(page - 1)}>← Newer activity</Link> : <span />}{page * 25 < result.count ? <Link className={styles.button} href={pageUrl(page + 1)}>Older activity →</Link> : null}</nav>
    </>}
  </div></main>;
}
