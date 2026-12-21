import Link from "next/link";
import { redirect } from "next/navigation";
import { PendingSubmitButton } from "@/app/components/pending-submit-button";
import { runManualPrintavoFetch } from "./actions";
import { ReloadFetchResults } from "./reload-results";
import { getCurrentProfile } from "@/lib/auth/current-profile";
import { canAccessFeature, featureFlags } from "@/lib/features/feature-flags";
import { createClient } from "@/utils/supabase/server";
import scheduleInput from "@/config/printavo-fetch.json";
import { printavoFetchConfigSchema } from "@/lib/printavo/fetch-schedule";
import { fetchReportFilters, fetchReportHref, getPrintavoFetchReport } from "@/lib/printavo/fetch-report";
import styles from "./printavo-fetch.module.css";

const fetchConfig = printavoFetchConfigSchema.parse(scheduleInput);
export const maxDuration = 180;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;
function dateTime(value: string | null, timeOnly = false) {
  return value ? new Intl.DateTimeFormat("en-US", {
    ...(timeOnly ? {} : { month: "short", day: "numeric" } as const),
    hour: "numeric", minute: "2-digit", timeZone: fetchConfig.timezone,
  }).format(new Date(value)) : "Not recorded";
}

export default async function PrintavoSyncPage({ searchParams }: { searchParams: SearchParams }) {
  const { profile } = await getCurrentProfile();
  if (!canAccessFeature(profile, "printavoFetching")) redirect("/dashboard");
  const params = await searchParams;
  const filters = fetchReportFilters(params);
  const report = await getPrintavoFetchReport(await createClient(), filters, fetchConfig.timezone);
  const latest = report?.runs[0];
  const selected = report?.selected_run;
  const today = filters.scope === "today";
  const historical = !!selected && selected.id !== report?.latest_run_id;
  const skipped = Array.isArray(params.skipped) ? params.skipped[0] : params.skipped;
  const skipMessage = skipped === "running" ? "A fetch is already running. No extra Printavo request was sent."
    : skipped === "vendor_cooldown" ? "Printavo requested a cooldown. No extra request was sent; try again later."
    : skipped ? "Another fetch started recently. Wait one minute before trying again." : null;
  const pages = report ? Math.max(1, Math.ceil(report.total_orders / report.page_size)) : 1;
  if (report && filters.page > pages) redirect(fetchReportHref({ ...filters, page: pages }));
  const resultsTitle = today ? "Today’s saved orders" : historical ? "Orders from this fetch" : "Orders from the latest fetch";

  return (
    <main className={styles.shell}>
      <div className={styles.container}>
        <Link className={styles.back} href="/dashboard" prefetch={false}>← Order Desk</Link>
        <header className={styles.header}>
          <div><p className={styles.eyebrow}>Mythic / Printavo</p><h1>Printavo Sync</h1><p className={styles.subtitle}>A clear view of what came in from Printavo, and what changed.</p></div>
        </header>
        <div className={styles.statusBar}>
          <span><span className={styles.statusDot} data-enabled={featureFlags.printavoScheduledFetching} />{featureFlags.printavoScheduledFetching ? "Background fetching enabled for production" : "Background fetching not activated"}</span>
          <span>{latest ? <>Latest attempt <strong>{dateTime(latest.started_at)}</strong> · {latest.status}</> : "No fetches recorded yet"}</span>
          <span>All times are Tulsa time</span>
        </div>
        {params.error ? <p className={styles.error} role="alert">The manual fetch could not finish. Saved orders were preserved. Review the fetch history below and try again later.</p> : null}
        {skipMessage ? <p className={styles.notice} role="status">{skipMessage}</p> : null}
        <section className={`${styles.panel} ${styles.manualFetch}`} aria-labelledby="manual-fetch-title">
          <div><h2 id="manual-fetch-title">Manual fetch</h2><p id="manual-fetch-help" className={styles.help}>Check up to 10, 25, or 100 of the most recently updated Printavo orders. These may include orders already saved in Mythic; only new or changed data creates a snapshot. This does not change the automatic schedule or its coverage checkpoint.</p></div>
          <form action={runManualPrintavoFetch} className={styles.fetchForm}>
            <label htmlFor="manual-fetch-limit">Recent orders to check</label>
            <select id="manual-fetch-limit" name="limit" defaultValue="10" aria-describedby="manual-fetch-help">
              <option value="10">Small · latest 10</option><option value="25">Medium · latest 25</option><option value="100">Large · latest 100</option>
            </select>
            <PendingSubmitButton className={styles.primaryButton} pendingLabel="Fetching orders…">Fetch latest orders</PendingSubmitButton>
          </form>
        </section>

        {!report ? <section className={styles.error} role="alert"><h2>Fetch results are unavailable</h2><p>Saved orders are preserved. Reload this page to try again.</p><ReloadFetchResults /></section> : <>
          <nav className={styles.toolbar} aria-label="Fetch results period">
            <div className={styles.filters}>
              <Link href={fetchReportHref()} prefetch={false} aria-current={!today && !historical ? "page" : undefined}>Latest fetch</Link>
              <Link href={fetchReportHref({ scope: "today" })} prefetch={false} aria-current={today ? "page" : undefined}>Today</Link>
              {historical ? <span className={styles.selectedFilter}>Selected fetch · {dateTime(selected.started_at)}</span> : null}
            </div>
            <ReloadFetchResults />
          </nav>
          <section className={styles.metrics} aria-label={today ? "Today’s fetch summary" : "Fetch summary"}>
            <div><span>{today ? "Order checks today" : "Orders checked"}</span><strong>{report.stats.checks}</strong><small>{today ? "Fetches started today, including repeat checks" : selected ? dateTime(selected.started_at) : "No fetch selected"}</small></div>
            <div data-tone="new"><span>New to Mythic</span><strong>{report.stats.new_orders}</strong><small>{today ? "First saved today" : "First saved in this fetch"}</small></div>
            <div data-tone="updated"><span>Updated orders</span><strong>{report.stats.updated_orders}</strong><small>{today ? "Previously saved orders changed today" : "Saved order data changed"}</small></div>
          </section>
          <section className={styles.panel} aria-labelledby="fetch-results-heading">
            <div className={styles.panelHeading}>
              <div><p className={styles.eyebrow}>{today ? `${report.day} / Tulsa` : selected ? `${selected.trigger} / ${selected.status}` : "Saved results"}</p><h2 id="fetch-results-heading">{resultsTitle}</h2><p>{today ? "One row per order, using its most recent snapshot saved today." : "New means first saved in Mythic. Updated means the saved order data changed."}</p></div>
              <span>{report.total_orders} {report.total_orders === 1 ? "order" : "orders"}</span>
            </div>
            {!today && selected?.status === "running" ? <p className={styles.inlineNotice} role="status">This fetch is still running. Counts may be incomplete; reload saved results after it finishes.</p> : null}
            {!today && selected?.status === "failed" ? <p className={styles.inlineNotice}>This fetch did not finish. Any orders saved before it stopped are shown below.</p> : null}
            {!today && selected?.coverage_limited ? <p className={styles.inlineNotice}>{selected.trigger === "scheduled" && selected.coverage_complete === false ? "Scheduled coverage is incomplete: the page or time budget was reached. The previous checkpoint was preserved; the next scheduled check will retry. Review the coverage budget if this keeps happening." : "This fetch checked a limited recent-order window. Older Printavo orders may be outside it."}</p> : null}
            {report.orders.length ? <table className={styles.table}>
              <thead><tr><th scope="col">Order</th><th scope="col">What came through</th><th scope="col">Saved in Mythic</th></tr></thead>
              <tbody>{report.orders.map(order => <tr key={order.order_id} data-latest={!!order.latest_fetch}>
                <td data-label="Order"><Link className={styles.orderName} href={`/orders/${order.order_id}`} prefetch={false}>{order.name}</Link><span className={styles.orderMeta}>#{order.order_number}{order.customer ? ` · ${order.customer}` : ""}</span></td>
                <td data-label="What came through"><span className={styles.badge} data-kind={order.change_kind}>{order.change_kind === "new" ? "New to Mythic" : order.change_kind === "updated" ? "Updated order" : "No change"}</span>{order.latest_fetch ? <span className={styles.latestLabel}>● Latest fetch</span> : null}</td>
                <td data-label="Saved in Mythic"><time dateTime={order.fetched_at}>{dateTime(order.fetched_at, today)}</time><span className={styles.orderMeta}>Printavo snapshot</span></td>
              </tr>)}</tbody>
            </table> : <div className={styles.empty}>
              <h3>{today ? "No snapshots saved today" : !selected ? "No fetch results yet" : selected.status === "succeeded" ? "No changed orders to save" : "No orders saved by this fetch"}</h3>
              <p>{today ? "New or changed orders will appear here after a fetch saves them." : selected?.status === "succeeded" ? `${selected.records_seen} order checks completed. No new or changed snapshots were saved.` : "Use Fetch latest orders to check Printavo, or choose an earlier fetch from the history."}</p>
            </div>}
            <div className={styles.tableFooter}>
              <p>{report.stats.unchanged_checks !== undefined ? `${report.stats.unchanged_checks} checks found no changes. ` : ""}Unchanged checks do not create new snapshots.{report.stats.unchanged_orders ? ` ${report.stats.unchanged_orders} orders here were re-saved without changes by earlier fetching behavior.` : ""}</p>
              {pages > 1 || filters.page > 1 ? <nav aria-label="Fetch result pages" className={styles.pagination}>
                {filters.page > 1 ? <Link href={fetchReportHref({ ...filters, page: filters.page - 1 })} prefetch={false}>← Previous</Link> : null}<span>Page {filters.page} of {pages}</span>
                {filters.page < pages ? <Link href={fetchReportHref({ ...filters, page: filters.page + 1 })} prefetch={false}>Next →</Link> : null}
              </nav> : null}
            </div>
          </section>
          <details className={styles.disclosure}>
            <summary><span>Fetch history <small>Recent attempts and saved results</small></span><span>{report.runs.length} recent</span></summary>
            <div className={styles.history}>{report.runs.length ? report.runs.map(run => <div key={run.id} className={styles.historyRow} data-latest={run.id === report.latest_run_id}>
              <div><Link className={styles.textLink} href={fetchReportHref({ runId: run.id })} prefetch={false}>{dateTime(run.started_at)}</Link><span className={styles.orderMeta}>{run.trigger}{run.id === report.latest_run_id ? " · Latest fetch" : ""}</span></div>
              <div><span className={styles.runStatus} data-status={run.status}>{run.status}</span>{run.error_message ? <p className={styles.historyError}>{run.error_message}</p> : null}</div><span>{run.records_seen} checked · {run.records_upserted} snapshots</span>
            </div>) : <p className={styles.help}>No fetch attempts recorded.</p>}</div>
          </details>
        </>}
        <details className={styles.disclosure}>
          <summary><span>Automatic fetch schedule <small>Tulsa time · adjusts for daylight saving time</small></span><span>View schedule</span></summary>
          <div className={styles.schedule}>
            <p className={styles.help}>{featureFlags.printavoScheduledFetching ? "Fetching is permitted in production. Check fetch history to confirm runs." : "Automatic fetching is not activated in this environment. This is the configured production schedule."}</p>
            <ul>{fetchConfig.checks.map(check => <li key={check.name}><strong>{check.name}</strong><span>{check.days.map(day => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][day]).join(", ")} · {"times" in check ? check.times.join(", ") : `${check.from}–${check.through}, every ${check.everyMinutes} minutes${check.includeEnd ? ", plus a closing check" : ""}`}</span></li>)}</ul>
            <p className={styles.help}>Automatic checks page through recently updated orders until they cover the previous completed check, with a {fetchConfig.coverage.overlapSeconds / 60}-minute overlap. Each run has a {fetchConfig.coverage.maxPages}-page safety limit and a time budget; incomplete checks preserve the previous checkpoint. The first scheduled check starts with a configurable {fetchConfig.coverage.initialLookbackHours}-hour lookback; it does not import the entire historical account. Manual fetches check your selected recent-order window. Fetches share a lock and cooldown; all app requests to Printavo share a request limit. Target times may start up to 15 minutes later on Vercel Hobby.</p>
          </div>
        </details>
        <p className={styles.footnote}>This page reads saved results. Only “Fetch latest orders” contacts Printavo.</p>
      </div>
    </main>
  );
}
