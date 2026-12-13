"use client";

import Link from "next/link";
import { useActionState, useId, useState } from "react";
import { PendingSubmitButton } from "@/app/components/pending-submit-button";
import { isLocalDeliveryStatus, printavoDeliveryOverview, type SavedPrintavoOrder } from "@/lib/delivery/printavo-orders";
import { createPrintavoDeliveryJob } from "./actions";
import { DeliveryAddressInput } from "./delivery-address-input";
import styles from "./delivery-desk.module.css";

export function PrintavoOrderIntake({ orders, available, truncated, canTrackJobs }: { orders: SavedPrintavoOrder[]; available: boolean; truncated: boolean; canTrackJobs: boolean }) {
  const [query, setQuery] = useState("");
  const [readyOnly, setReadyOnly] = useState(true);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const selected = orders.find(order => order.order_id === selectedId);
  const matching = orders.filter(order => (!readyOnly || isLocalDeliveryStatus(order.status_name)) &&
    [order.visual_id, String(order.order_id), order.customer_name, order.overview, order.address].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  return <section className={styles.printavoIntake} aria-label="Add delivery from Printavo">
    <header className={styles.printavoHeading}><div><p className={styles.eyebrow}>Saved Printavo orders</p><h2>Add an order to delivery planning</h2><p>Uses saved snapshots. Status and shipping details may have changed since the last fetch.</p></div><span className={styles.savedDataBadge}>Saved data · no live sync</span></header>
    {!available ? <p role="alert" className={styles.warningText}>Saved orders could not be loaded. This environment may need the saved Printavo order setup. Your delivery board is still available.</p> : <>
      <div className={styles.printavoFilters}><label>Find a saved order<input className={styles.field} type="search" maxLength={150} placeholder="Invoice, customer, job, or address" value={query} onChange={event => setQuery(event.target.value)} /></label><label className={styles.printavoReadyFilter}><input type="checkbox" checked={readyOnly} onChange={event => setReadyOnly(event.target.checked)} />Complete · Local Delivery only</label></div>
      {truncated ? <p className={styles.warningText}>Showing the 500 most recently saved orders. Older orders may be missing.</p> : null}
      <div className={styles.printavoWorkspace}>
        <div className={styles.printavoOrderList}><p className={styles.plannerHelp}>{matching.length} matching saved {matching.length === 1 ? "order" : "orders"}{matching.length > 20 ? " · first 20 shown; narrow your search" : ""}</p>
          {matching.slice(0, 20).map(order => <button type="button" key={order.order_id} className={styles.printavoOrder} aria-pressed={order.order_id === selectedId} onClick={() => setSelectedId(order.order_id)}><strong>#{order.visual_id} · {order.customer_name}</strong>{order.overview ? <span>{order.overview}</span> : null}<span>{order.status_name}{order.due_date ? ` · Due ${order.due_date}` : ""}</span><span>{order.address || "No shipping address saved"}</span>{order.job_id ? <span className={styles.doneBadge}>Already added · {order.job_status}</span> : null}</button>)}
          {!matching.length ? <p className={styles.emptyPlanner}>{orders.length ? "No matches. Try another search or turn off the status filter to browse other saved orders." : "No saved orders yet. An administrator can fetch orders once the updated Printavo credentials are available."}</p> : null}
        </div>
        <div className={styles.printavoDraft}>{selected ? <PrintavoDeliveryDraft key={selected.order_id} order={selected} canTrackJobs={canTrackJobs} /> : <p className={styles.emptyPlanner}>Choose an order to review its shipping address and create a delivery job.</p>}</div>
      </div>
    </>}
  </section>;
}

function PrintavoDeliveryDraft({ order, canTrackJobs }: { order: SavedPrintavoOrder; canTrackJobs: boolean }) {
  const [overview, setOverview] = useState(printavoDeliveryOverview(order));
  const [address, setAddress] = useState(order.address || "");
  const [type, setType] = useState("delivery");
  const [salesperson, setSalesperson] = useState(order.salesperson_name || "");
  const [details, setDetails] = useState("");
  const [state, action] = useActionState(createPrintavoDeliveryJob, { message: "" });
  const helpId = useId();
  const jobId = state.jobId || order.job_id;
  return <form action={action} onReset={event => event.preventDefault()} className={styles.printavoDeliveryForm}>
    <input name="order_id" type="hidden" value={order.order_id} />
    <h3>Invoice #{order.visual_id}</h3><p className={styles.plannerHelp}>Snapshot saved {new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Chicago" }).format(new Date(order.fetched_at))} Tulsa time.</p>
    {order.job_id ? <p className={styles.formStatus}>This order already has a delivery job ({order.job_status}). Its saved address, schedule, and completion records are preserved.</p> : <>
      {!isLocalDeliveryStatus(order.status_name) ? <p className={styles.warningText}>Saved status: {order.status_name}. Confirm the order is ready before dispatching it.</p> : null}
      <label>Delivery overview<input className={styles.field} name="overview" maxLength={500} value={overview} onChange={event => setOverview(event.target.value)} required /></label>
      <label>Delivery address<DeliveryAddressInput value={address} onChange={setAddress} required helpId={helpId} /></label>
      <p id={helpId} className={styles.plannerHelp}>{order.address ? "Prefilled from the order’s shipping address." : "No shipping address was saved. Enter the delivery destination."} Use a full street address, city, state, and ZIP. Edits apply to this delivery only; Printavo stays unchanged. Saving verifies the address with Google and calculates its zone.</p>
      <div className={styles.runEditorGrid}><label>Stop type<select className={styles.field} name="type" value={type} onChange={event => setType(event.target.value)}><option value="delivery">Delivery</option><option value="pickup">Pickup</option><option value="errand">Errand / operational stop</option><option value="sales">Sales visit</option></select></label><label>Salesperson<input className={styles.field} name="salesperson" value={salesperson} onChange={event => setSalesperson(event.target.value)} maxLength={150} /></label></div>
      <label>Other details<textarea className={styles.field} name="details" maxLength={2000} value={details} onChange={event => setDetails(event.target.value)} /></label>
      <PendingSubmitButton className={styles.primary} pendingLabel="Verifying and adding…" disabled={!!state.jobId}>Add to delivery plan</PendingSubmitButton>
    </>}
    {state.message ? <p role={state.error ? "alert" : "status"} className={state.error ? styles.formError : styles.formStatus}>{state.message}</p> : null}
    {jobId && canTrackJobs ? <Link className={styles.textAction} href={`/job-tracking/${jobId}`}>View delivery status & activity →</Link> : null}
  </form>;
}
