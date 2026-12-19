"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { OperationsOverview } from "@/lib/printavo/operations-data";
import { OPERATIONS_FILTERS, formatOrderDueDate, formatSnapshotTime, matchesOperationsFilter, selectOperationsOrders, type OperationsFilter } from "@/lib/printavo/operations-orders";
import { orderDetailHref } from "@/lib/delivery/order-links";
import { SourceValue } from "./source-value";
import styles from "./operations-desk.module.css";

const PAGE_SIZE = 25;

export function OperationsOrderList({ overview, today }: { overview: OperationsOverview; today: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [filter, setFilter] = useState<OperationsFilter>("active");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const matching = selectOperationsOrders(overview.orders, filter, query);
  const maxPage = Math.max(0, Math.ceil(matching.length / PAGE_SIZE) - 1);
  const currentPage = Math.min(page, maxPage);
  const visible = matching.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);
  const label = OPERATIONS_FILTERS.find(item => item.key === filter)?.label ?? "All active";
  const newestSnapshot = overview.orders.reduce<string | null>((latest, order) => !latest || order.fetchedAt > latest ? order.fetchedAt : latest, null);
  const olderSnapshots = overview.orders.filter(order => !!newestSnapshot && Date.parse(newestSnapshot) - Date.parse(order.fetchedAt) > 7 * 86400000).length;

  return <section id="printavo-orders" className={styles.orderDesk} aria-label="Order desk">
    <header className={styles.headingRow}>
      <div><p className={styles.eyebrow}>Mythic / Operations</p><h1 className={styles.title}>The order desk.</h1><p className={styles.subtitle}>Orders in play, from apparel coordination through fulfillment.</p></div>
      <div className={styles.headingActions}><div className={styles.syncSummary}><span>Last successful Printavo fetch</span><strong>{formatSnapshotTime(overview.lastSuccess?.finished_at ?? overview.lastSuccess?.started_at ?? null)}</strong></div><button type="button" className={styles.button} disabled={pending} onClick={() => startTransition(() => router.refresh())}>{pending ? "Reloading…" : "↻ Reload saved orders"}</button></div>
    </header>
    <div className={styles.coverage}>
      <span><strong>Saved Printavo orders</strong>{overview.totalSaved !== null ? ` · ${overview.totalSaved} on file` : ""}</span>
      <span>{olderSnapshots ? `${olderSnapshots} orders have snapshots more than a week older than the newest fetch.` : "Each value reflects its order’s saved snapshot."} Hover, focus, or tap a stage, payment, or date for its source.</span>
      <Link href="/reporting/printavo-sync" className={styles.textLink}>Printavo fetching →</Link>
    </div>
    {overview.latestRun?.status === "failed" ? <p role="status" className={styles.notice}>The latest Printavo fetch failed. This view is using saved orders; the successful fetch time above is unchanged.</p> : null}
    {overview.latestRun?.status === "running" ? <p role="status" className={styles.notice}>A Printavo fetch is running. Reload saved orders after it finishes to see newly saved values.</p> : null}
    {overview.latestRun?.coverage_limited ? <p role="status" className={styles.notice}>The latest fetch reached its recent-order limit. This is a bounded snapshot view; older Printavo updates may be outside that fetch.</p> : null}
    {overview.syncHistoryUnavailable ? <p role="status" className={styles.notice}>Fetch history is unavailable. Use each value’s source note to check when that order was saved.</p> : null}
    {overview.truncated ? <p role="status" className={styles.notice}>Showing the newest 500 saved orders. Filters and search apply to those records; older saved orders may be outside this view.</p> : null}
    {overview.skipped ? <p role="status" className={styles.notice}>Some saved records could not be read and are excluded from this view. The list may be incomplete.</p> : null}
    {!overview.ok ? <div role="alert" className={styles.error}><h2>Saved orders could not be loaded.</h2><p>Reload to try again. An administrator can check Printavo fetching if the problem continues.</p></div> : <>
      <div className={styles.toolbar}>
        <div className={styles.filters} role="group" aria-label="Filter saved orders">{OPERATIONS_FILTERS.map(item => <button key={item.key} type="button" className={styles.filter} aria-pressed={filter === item.key} onClick={() => { setFilter(item.key); setPage(0); }}>{item.label}<span>{overview.orders.filter(order => matchesOperationsFilter(order, item.key)).length}</span></button>)}</div>
        <label className={styles.search}><span className={styles.srOnly}>Search saved orders</span><input type="search" placeholder="Find order, customer, or status" value={query} onChange={event => { setQuery(event.target.value); setPage(0); }} /></label>
      </div>
      <section className={styles.panel} aria-labelledby="active-orders-heading">
        <div className={styles.panelHeading}><div><h2 id="active-orders-heading">{filter === "active" ? "Active orders" : label}</h2><p>{filter === "active" ? "Open work and financial follow-up. Quotes and closed records are kept separate." : "Filtered from saved Printavo records."}</p></div><span aria-live="polite">{matching.length} matching {matching.length === 1 ? "order" : "orders"}</span></div>
        {visible.length ? <table className={styles.table}><thead><tr><th scope="col">Order / apparel</th><th scope="col">Due</th><th scope="col">Stage</th><th scope="col">Payment</th></tr></thead><tbody>{visible.map(order => {
          const pastDue = !!order.dueKey && order.dueKey < today;
          const productionDeadline = ["preproduction", "apparel", "production"].includes(order.stage.group);
          return <tr key={order.id}>
            <td data-label="Order"><Link className={styles.orderName} href={orderDetailHref(order.id)}>{order.name}</Link><span className={styles.orderMeta}>#{order.number}{order.customer ? ` · ${order.customer}` : ""}</span><span className={styles.apparel}>{order.apparel.label}</span></td>
            <td data-label="Due"><SourceValue source={order.dueSource} label={`Data source for due date: ${formatOrderDueDate(order.dueKey)}`} className={pastDue && productionDeadline ? styles.pastDue : undefined}>{formatOrderDueDate(order.dueKey)}</SourceValue>{order.dueKey === today ? <span className={styles.dueNote}>Due today</span> : pastDue && productionDeadline ? <span className={styles.dueNote}>Past due date · review</span> : order.stage.group === "fulfillment" && pastDue ? <span className={styles.orderMeta}>Handoff follow-up</span> : null}</td>
            <td data-label="Stage"><SourceValue source={order.stageSource} label={`Data source for stage: ${order.stage.label}`}><span className={styles.badge} data-tone={order.stage.tone}>{order.stage.label}</span></SourceValue></td>
            <td data-label="Payment"><SourceValue source={order.paymentSource} label={`Data source for payment: ${order.payment.label}${order.payment.detail ? `, ${order.payment.detail}` : ""}`}><span className={styles.paymentValue}><span className={styles.badge} data-tone={order.payment.tone}>{order.payment.label}</span>{order.payment.detail ? <span className={styles.paymentDetail}>{order.payment.detail}</span> : null}</span></SourceValue></td>
          </tr>;
        })}</tbody></table> : <div className={styles.empty}><h3>{query ? "No matching orders" : overview.orders.length ? "No orders in this view" : "No saved orders yet"}</h3><p>{query ? "Try an order number, customer, or a different status. Search applies to the selected filter." : overview.orders.length ? "Choose another filter to browse the saved records." : "Use Printavo fetching to save orders, then reload this view."}</p>{query ? <button className={styles.button} type="button" onClick={() => { setQuery(""); setPage(0); }}>Clear search</button> : null}</div>}
        <footer className={styles.listFooter}><span>{matching.length ? `${currentPage * PAGE_SIZE + 1}–${Math.min((currentPage + 1) * PAGE_SIZE, matching.length)} of ${matching.length}` : "0"} saved {matching.length === 1 ? "order" : "orders"} · stage, then due date</span>{maxPage > 0 ? <nav className={styles.pagination} aria-label="Saved order pages"><button type="button" className={styles.button} disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Previous</button><span>Page {currentPage + 1} of {maxPage + 1}</span><button type="button" className={styles.button} disabled={currentPage >= maxPage} onClick={() => setPage(currentPage + 1)}>Next</button></nav> : null}</footer>
      </section>
    </>}
  </section>;
}
