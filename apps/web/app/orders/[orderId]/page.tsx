import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { getCurrentProfile } from "@/lib/auth/current-profile";
import { canAccessFeature, canImportPrintavoDelivery, canViewOrderDetails } from "@/lib/features/feature-flags";
import { getSavedPrintavoOrders, isLocalDeliveryStatus } from "@/lib/delivery/printavo-orders";
import { getOrderDelivery } from "@/lib/delivery/order-detail";
import { printavoOrderHref,contactEmailHref,contactPhoneHref } from "@/lib/printavo/workspace";
import { safeOrderDeskReturn } from "@/lib/printavo/order-desk-state";
import { businessDate, isDate } from "@/lib/delivery/policy";
import { deliveryPlanHref, savedOrderId } from "@/lib/delivery/order-links";
import { displayDay, displayDeparture } from "@/lib/delivery/planning";
import { getOperationsOrderSummary } from "@/lib/printavo/operations-data";
import { formatOrderDueDate, formatSnapshotTime, orderDateKey, type OrderSource } from "@/lib/printavo/operations-orders";
import { activityTime } from "@/lib/activity/events";
import { createClient } from "@/utils/supabase/server";
import { SourceValue } from "@/app/dashboard/source-value";
import { OrderPanels } from "../order-panels";
import { OrderScheduler } from "../order-scheduler";
import { OrderRefresh } from "../order-refresh";
import styles from "../orders.module.css";
import overviewStyles from "../../dashboard/operations-desk.module.css";

export const metadata = { title: "Order details · Mythic", robots: { index: false, follow: false } };
export const maxDuration = 180;

export default async function OrderDetailPage({ params, searchParams }: { params: Promise<{ orderId: string }>; searchParams: Promise<{ returnDate?: string; returnRun?: string; returnDesk?: string }> }) {
  const { profile, user } = await getCurrentProfile();
  if (!canViewOrderDetails(profile)) redirect("/dashboard");
  const orderId = savedOrderId((await params).orderId);
  if (!orderId) notFound();
  const query = await searchParams;
  const deskHref = safeOrderDeskReturn(typeof query.returnDesk === "string" ? query.returnDesk : undefined);
  const returnDate = typeof query.returnDate === "string" && isDate(query.returnDate) ? query.returnDate : null;
  const returnRun = z.uuid().safeParse(query.returnRun);
  const canSchedule = canImportPrintavoDelivery(profile);
  const client = await createClient();
  // Saved order facts are allowlisted for employees; source payloads stay private.
  const [saved, full, delivery] = await Promise.all([
    getSavedPrintavoOrders(client, orderId),
    getOperationsOrderSummary(client, orderId),
    canSchedule ? getOrderDelivery(client, orderId) : Promise.resolve(null),
  ]);
  const order = saved.orders[0];
  if (saved.ok && !order) notFound();
  if (!order || !saved.ok) return <main className={`${overviewStyles.shell} ${styles.shell}`}><div className={styles.container}><Link href={deskHref}>← Order Desk</Link><p role="alert" className={styles.warning}>This saved order could not be loaded. Reload to try again.</p></div></main>;
  const operations = full?.data?.order;
  const showRawStatus = !operations || order.status_name.replace(/[^a-z0-9]/gi, "").toLowerCase() !== operations.stage.label.replace(/[^a-z0-9]/gi, "").toLowerCase();
  const checkedAt = full?.data?.checkedAt;
  const emailHref = contactEmailHref(operations?.contactEmail ?? null);
  const phoneHref = contactPhoneHref(operations?.contactPhone ?? null);
  const stop = delivery?.stop ?? null;
  const route = stop?.delivery_routes;
  const routeDriver = route?.driver_name;
  const today = businessDate();
  const planHref = deliveryPlanHref(route?.delivery_date ?? today, route?.id, stop?.id);
  const status = stop?.delivery_proofs ? "Completed" : stop?.archived_at ? "Archived" : stop?.loaded ? "Loaded" : stop?.route_id ? "Scheduled" : stop ? "Unscheduled" : "Not scheduled";
  const source: OrderSource = { heading: "Saved Printavo status", lines: [`Saved orderstatus.name: “${order.status_name}”.`, "This describes the order in Printavo. Delivery scheduling and completion are recorded separately in Mythic."], savedAt: order.fetched_at };
  const dueSource: OrderSource = { heading: "Saved Printavo due date", lines: [`Order due_date: ${order.due_date || "Not recorded"}.`, "This is the order due date. It is separate from a Delivery Desk appointment."], savedAt: order.fetched_at };
  return <main className={`${overviewStyles.shell} ${styles.shell}`}><div className={styles.container}>
    <nav className={styles.breadcrumbs} aria-label="Order navigation"><Link href={deskHref}>← Order Desk</Link>{returnDate && canSchedule ? <Link href={deliveryPlanHref(returnDate, returnRun.success ? returnRun.data : null, stop?.id)}>← Return to Delivery Desk</Link> : null}</nav>
    <header className={styles.header}><div><p className={styles.eyebrow}>Mythic / Order #{order.visual_id}</p><h1>{operations?.name ?? order.overview ?? order.customer_name}</h1><p className={styles.subtitle}>Customer: {operations?.customer ?? order.customer_name}</p><p className={styles.muted}>Contact: {operations?.contactName ?? "Not recorded"} · Salesperson: {operations?.salesperson ?? order.salesperson_name ?? "Not recorded"}</p><div className={styles.actions}>{emailHref?<a className={styles.textButton} href={emailHref}>Email contact</a>:null}{phoneHref?<a className={styles.textButton} href={phoneHref}>Call contact</a>:null}</div></div><div className={styles.actions}><a className={styles.button} href={printavoOrderHref(orderId)!} target="_blank" rel="noreferrer">Open in Printavo ↗</a><a className={styles.button} href="#delivery">{stop ? "View delivery" : "Arrange delivery"} ↓</a></div></header>
    <div className={styles.freshness}><span>{checkedAt?`Last checked · ${formatSnapshotTime(checkedAt)}`:"No separate check time recorded"}</span><span>Snapshot saved · {formatSnapshotTime(order.fetched_at)}</span></div>
    {canAccessFeature(profile, "printavoFetching") ? <OrderRefresh key={orderId} orderId={orderId} /> : null}
    <section id="order-summary" className={styles.summary} aria-label="Order summary">
      <div><h2>Order stage</h2><SourceValue source={operations?.stageSource ?? source} label="Data source for order stage"><span className={overviewStyles.badge} data-tone={operations?.stage.tone}>{operations?.stage.label ?? order.status_name}</span></SourceValue>{showRawStatus?<p className={styles.muted}>{order.status_name}</p>:null}{operations?.paymentReview?<p className={styles.statusReview}>Paid · status needs review. The saved Printavo stage is unchanged.</p>:null}</div>
      <div><h2>Payment</h2>{operations ? <><SourceValue source={operations.paymentSource} label="Data source for payment"><span className={overviewStyles.badge} data-tone={operations.payment.tone}>{operations.payment.label}</span></SourceValue>{operations.payment.detail ? <p className={styles.muted}>{operations.payment.detail}</p> : null}</> : <p className={styles.muted}>{full && !full.ok ? "Payment could not be loaded." : "Commercial details are limited to authorized accounts."}</p>}</div>
      <div><h2>Order due date</h2><SourceValue source={operations?.dueSource ?? dueSource} label="Data source for order due date">{formatOrderDueDate(orderDateKey(order.due_date))}</SourceValue><p className={styles.muted}>Delivery appointment is separate.</p></div>
      <div><h2>Delivery Desk</h2><span className={overviewStyles.badge} data-tone={stop?.delivery_proofs ? "green" : "blue"}>{delivery && !delivery.ok ? "Unavailable" : canSchedule ? status : "Access unavailable"}</span>{route ? <p className={styles.muted}>{displayDay(route.delivery_date)} · {route.run_name}</p> : null}</div>
    </section>
    <section id="delivery" className={styles.panel} aria-labelledby="order-delivery-title">
      <header className={styles.panelHeader}><div><p className={styles.eyebrow}>Fulfillment</p><h2 id="order-delivery-title">Delivery & scheduling</h2></div>{canSchedule ? <Link href={planHref} className={styles.button}>Open Delivery Desk ↗</Link> : null}</header>
      {!canSchedule ? <p className={styles.muted}>Delivery scheduling is unavailable for this account.</p> : !delivery?.ok ? <p className={styles.warning} role="alert">Delivery records could not be loaded. Reload before scheduling.</p> : <>
        <dl className={styles.deliveryFields}><div><dt>Delivery destination</dt><dd>{stop ? stop.address || "No destination saved" : order.address || "No shipping address saved"}</dd><p className={styles.muted}>{stop ? "Saved Delivery Desk destination" : "From the saved Printavo shipping address"}</p></div><div><dt>Assigned run</dt><dd>{route ? `${displayDay(route.delivery_date)} · ${displayDeparture(route.departure_time)} · ${route.run_name}` : "Not assigned to a run"}</dd>{route ? <p className={styles.muted}>{routeDriver || "Driver unassigned"} · Tulsa time</p> : null}</div>{stop ? <div><dt>Stop details</dt><dd>{stop.carton_count !== null ? `${stop.carton_count} cartons` : "Cartons not recorded"}{stop.time_window ? ` · ${stop.time_window}` : ""}</dd>{stop.contact_name || stop.contact_phone ? <p className={styles.muted}>{stop.contact_name} {stop.contact_phone}</p> : null}{stop.driver_instructions ? <p className={styles.muted}>{stop.driver_instructions}</p> : null}</div> : null}</dl>
        {stop && stop.address !== order.address ? <p className={styles.muted}>The delivery destination differs from the saved Printavo shipping address. Scheduling keeps the Delivery Desk destination.</p> : null}
        {stop?.delivery_proofs ? <div className={styles.success}>Delivery completed{stop.delivery_proofs.delivered_at ? ` · ${activityTime(stop.delivery_proofs.delivered_at)} Tulsa time` : ""}. <Link href={`/delivery-planning/history/${stop.delivery_proofs.id}`}>View delivery proof →</Link></div> : stop?.archived_at ? <p className={styles.warning}>This order’s delivery is archived. Its existing record is preserved.</p> : delivery.preferenceBlocked ? <p className={styles.warning}>The customer’s pickup/delivery preference {delivery.preference === "pickup" ? "is pickup" : "is pending"}. Resolve it before scheduling a delivery.</p> : <>
          {!isLocalDeliveryStatus(order.status_name) ? <p className={styles.warning}>Printavo status: {order.status_name}. Confirm production and the delivery arrangement before dispatching.</p> : null}
          {operations && operations.payment.label !== "Paid" ? <p className={styles.warning}>Payment is not confirmed paid. Advance scheduling is allowed; confirm payment arrangements and production readiness before dispatch.</p> : null}
          {delivery.truncated ? <p className={styles.warning}>Showing the first 500 upcoming runs. Open Delivery Desk if your run is missing.</p> : null}
          <OrderScheduler key={orderId} orderId={orderId} address={order.address} stop={stop} runs={delivery.runs} today={today} />
        </>}
      </>}
    </section>
    <OrderPanels key={`${orderId}:${order.fetched_at}`} orderId={orderId} viewerId={user.id} canViewLines={canViewOrderDetails(profile)} />
    <details className={styles.sources}><summary>How these order values are populated</summary>{(operations ? [operations.stageSource, operations.paymentSource, operations.dueSource] : [source, dueSource]).map(item => <section key={item.heading}><h3>{item.heading}</h3><ul>{item.lines.map((line, index) => <li key={index}>{line}</li>)}</ul></section>)}</details>
  </div></main>;
}
