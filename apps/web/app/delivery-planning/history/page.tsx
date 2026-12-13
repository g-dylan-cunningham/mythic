import Link from "next/link";
import { getDeliveryHistory } from "@/lib/delivery/data";
import { isDate } from "@/lib/delivery/policy";
import { createClient } from "@/utils/supabase/server";
import { SetupNotice } from "../components";
import styles from "../delivery-desk.module.css";
import { getCurrentProfile } from "@/lib/auth/current-profile";
import { canAccessFeature } from "@/lib/features/feature-flags";

export default async function DeliveryHistory({ searchParams }: { searchParams: Promise<{ q?: string; from?: string; to?: string; page?: string }> }) {
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 150) : "";
  const from = typeof params.from === "string" && isDate(params.from) ? params.from : "";
  const to = typeof params.to === "string" && isDate(params.to) ? params.to : "";
  const page = Math.min(10000, Math.max(1, Number.parseInt(params.page || "1", 10) || 1));
  const invalidRange = !!(from && to && from > to);
  const supabase = await createClient();
  const { profile } = await getCurrentProfile();
  const result = await getDeliveryHistory(supabase, { q, from, to, page });
  if (result.error) return <SetupNotice />;
  const paginationUrl = (next: number) => `/delivery-planning/history?${new URLSearchParams({ q, from, to, page: String(next) })}`;
  const formatTime = (value: string) => new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
  return <div className={styles.page}>
    <header><p className={styles.eyebrow}>Delivery desk · History</p><h1 className={styles.title}>Completed deliveries and tasks</h1><p className={styles.subtitle}>Search saved completion records and delivery evidence. Dates and times use Tulsa time.</p></header>
    <form className={styles.historyFilters}>
      <label>Search completed deliveries<input name="q" type="search" maxLength={150} defaultValue={q} placeholder="Customer, invoice, address, driver, or recipient" /></label>
      <label>From<input name="from" type="date" defaultValue={from} /></label><label>Through<input name="to" type="date" defaultValue={to} /></label><button className={styles.primary}>Search history</button>
    </form>
    {invalidRange ? <p role="alert" className={styles.warningText}>Choose a start date on or before the end date.</p> : null}
    <div className={styles.pagination}><p>{result.count || 0} matching completions · Page {page}</p><Link href="/delivery-planning/history" className={styles.textAction}>Clear filters</Link></div>
    <section className={styles.historyRecords} aria-label="Completed deliveries and tasks">{result.data?.length ? result.data.map(proof => <article key={proof.id} className={styles.historyRecord}>
      <h2>{proof.customer_name}</h2><time dateTime={proof.delivered_at}>{formatTime(proof.delivered_at)}</time><p>{proof.address || "Checklist task"}</p>
      <p>{proof.visual_id ? `Invoice #${proof.visual_id} · ` : ""}{proof.delivery_method === "manual" ? "Task completion" : proof.delivery_method === "dropoff" ? "Drop-off" : "Customer handoff"}{proof.delivery_person_name ? ` · ${proof.delivery_person_name}` : ""}{proof.recipient_name ? ` · Received by ${proof.recipient_name}` : ""}</p>
      {proof.notes ? <p className="whitespace-pre-wrap">{proof.notes}</p> : null}
      {proof.photo_key || proof.signature_key ? <Link className={styles.textAction} href={`/delivery-planning/history/${proof.id}`}>View delivery proof ↗</Link> : null}
    </article>) : <p className={styles.emptyPlanner}>No completion records match these filters. Historical records from the original tool will appear after their separate import.</p>}</section>
    <nav className={styles.pagination} aria-label="Completion history pages">{page > 1 ? <Link className={styles.button} href={paginationUrl(page - 1)}>← Previous</Link> : <span />}{page * 25 < (result.count || 0) ? <Link className={styles.button} href={paginationUrl(page + 1)}>Next →</Link> : null}</nav>
    {canAccessFeature(profile, "jobTracking") ? <p className={styles.subtitle}>Looking for an unfinished job or its activity? <Link className={styles.textAction} href="/job-tracking">Open Job Tracking →</Link></p> : null}
  </div>;
}
