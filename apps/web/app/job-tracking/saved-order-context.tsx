import { activityDate, activityExactTime, activityTime } from "@/lib/activity/events";
import type { SavedPrintavoOrder } from "@/lib/delivery/printavo-orders";
import styles from "./tracking.module.css";

export function SavedOrderContext({ order, available }: { order: SavedPrintavoOrder | null; available: boolean }) {
  return <section className={styles.orderContext} aria-label="Saved Printavo order context">
    <header className={styles.orderContextHeader}><h2>Printavo order context</h2><span className={styles.savedBadge}>Saved data · No live sync</span></header>
    {order ? <>
      <dl className={styles.contextFields}>
        <div><dt>Saved Printavo status</dt><dd>{order.status_name}</dd></div>
        <div><dt>Order due date</dt><dd>{order.due_date ? activityDate(order.due_date) : "Not recorded"}</dd></div>
        <div><dt>Order salesperson</dt><dd>{order.salesperson_name || "Not recorded"}</dd></div>
      </dl>
      <p className={styles.muted}>Snapshot saved <time dateTime={order.fetched_at} title={activityExactTime(order.fetched_at)}>{activityTime(order.fetched_at)}</time> Tulsa time. Printavo may have changed since then. Its order status is separate from this job’s delivery status.</p>
    </> : <p className={styles.muted}>{available ? "No saved snapshot was found for this invoice." : "Saved Printavo context could not be loaded. Delivery status and activity are still available."}</p>}
  </section>;
}
