"use client";

import Link from "next/link";
import { useState } from "react";
import { isLocalDeliveryStatus, type SavedPrintavoOrder } from "@/lib/delivery/printavo-orders";
import { orderDetailHref } from "@/lib/delivery/order-links";
import styles from "./delivery-desk.module.css";

export function PrintavoOrderIntake({ orders, available, truncated, date, runId }: { orders: SavedPrintavoOrder[]; available: boolean; truncated: boolean; date: string; runId: string | null }) {
  const [query, setQuery] = useState("");
  const [readyOnly, setReadyOnly] = useState(true);
  const matching = orders.filter(order => (!readyOnly || isLocalDeliveryStatus(order.status_name)) &&
    [order.visual_id, String(order.order_id), order.customer_name, order.overview, order.address].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  return <section className={styles.printavoIntake} aria-label="Choose a Printavo order">
    <header className={styles.printavoHeading}><div><p className={styles.eyebrow}>Saved Printavo orders</p><h2>Choose an order to schedule</h2><p>Review the order, confirm its delivery destination, and choose a day and run on its details page.</p></div><span className={styles.savedDataBadge}>Saved Printavo data</span></header>
    {!available ? <p role="alert" className={styles.warningText}>Saved orders could not be loaded. Reload to try again.</p> : <>
      <div className={styles.printavoFilters}><label>Find a saved order<input className={styles.field} type="search" maxLength={150} placeholder="Invoice, customer, job, or address" value={query} onChange={event => setQuery(event.target.value)} /></label><label className={styles.printavoReadyFilter}><input type="checkbox" checked={readyOnly} onChange={event => setReadyOnly(event.target.checked)} />Complete · Local Delivery only</label></div>
      {truncated ? <p className={styles.warningText}>Showing the 500 most recently saved orders. Older orders may be missing.</p> : null}
      <div className={styles.printavoOrderList}><p className={styles.plannerHelp}>{matching.length} matching saved {matching.length === 1 ? "order" : "orders"}{matching.length > 20 ? " · first 20 shown; narrow your search" : ""}</p>
        {matching.slice(0, 20).map(order => <Link key={order.order_id} className={styles.printavoOrder} href={orderDetailHref(order.order_id, date, runId)}><strong>#{order.visual_id} · {order.customer_name}</strong>{order.overview ? <span>{order.overview}</span> : null}<span>{order.status_name}</span><span>{order.address || "No shipping address saved"}</span>{order.job_id ? <span className={styles.doneBadge}>Delivery · {order.job_status}</span> : null}<span>Review order & schedule →</span></Link>)}
        {!matching.length ? <p className={styles.emptyPlanner}>{orders.length ? "No matches. Try another search or turn off the status filter to browse other saved orders." : "No saved orders yet. An administrator can fetch orders from Printavo."}</p> : null}
      </div>
    </>}
  </section>;
}
