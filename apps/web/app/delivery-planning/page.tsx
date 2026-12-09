import Link from "next/link";
import { PendingSubmitButton } from "@/app/components/pending-submit-button";
import { getDeliveryBoard } from "@/lib/delivery/data";
import { businessDate, directionsUrl, hasVerifiedDestination, isDate } from "@/lib/delivery/policy";
import { createClient } from "@/utils/supabase/server";
import { saveRoute } from "./actions";
import { fieldClass, primaryClass, SetupNotice } from "./components";
import { TaskComposer } from "./task-composer";
import { RouteWorkspace } from "./route-workspace";
import { StopCard } from "./stop-card";
import { ReadyQueue } from "./ready-queue";
import styles from "./delivery-desk.module.css";

const messages: Record<string, string> = {
  invalid: "Check the form values and choose today or a future date when scheduling.",
  failed: "That change could not be saved. Refresh the page and try again.",
  conflict: "This stop has already changed or been completed. Refresh the route board.",
  attention: "Resolve this stop's address or customer preference before scheduling or completing it.",
  address: "A delivery destination needs a full street address, city, state, and ZIP. Open Show details → Delivery address to complete it.",
  verification: "This destination could not be verified. Choose Verify address to see the issue, or correct it in Show details → Delivery address.",
  created: "Task added to Ready.", scheduled: "Stop scheduled.", unscheduled: "Stop returned to Ready.",
  saved: "Details saved.", completed: "Task completed and added to delivery history.",
  deleted: "Task deleted from delivery planning.",
};

export default async function DeliveryBoard({ searchParams }: { searchParams: Promise<{ date?: string; message?: string; queue?: string }> }) {
  const params = await searchParams;
  const today = businessDate();
  const date = typeof params.date === "string" && isDate(params.date) ? params.date : today;
  const initialQueue = params.queue === "ready" || params.queue === "attention" ? params.queue : "selected";
  const board = await getDeliveryBoard(await createClient(), date);
  if (!board.ok) return <SetupNotice />;
  const routeUrl = directionsUrl(board.selected.map((stop) => stop.address || ""));
  const upcoming = Array.from(new Set([...board.selected, ...board.ready, ...board.attention].map((stop) => stop.delivery_routes?.delivery_date).filter((value): value is string => !!value && value >= today))).sort();
  const message = typeof params.message === "string" ? messages[params.message] : null;
  const isError = ["invalid", "failed", "conflict", "attention", "address", "verification"].includes(params.message || "");
  const loaded = board.selected.filter((stop) => stop.loaded).length;
  const ordersPulled = board.selected.filter((stop) => stop.loaded && stop.source_kind === "printavo").length;
  const remainingLoading = board.selected.length - loaded;
  // Ready also shows the selected day's run so every scheduled date stays visible.
  const readyStops = [...board.selected, ...board.ready];
  const stopPreviews = [...board.selected, ...board.ready, ...board.attention].map((stop) => ({
    id: stop.id, overview: stop.overview, address: stop.address, zone: stop.zone,
    loaded: stop.loaded, salesperson: stop.salesperson_name,
    verified: hasVerifiedDestination(stop), onRoute: stop.delivery_routes?.delivery_date === date, updatedAt: stop.updated_at,
  }));
  return (
    <div key={date} className={styles.page}>
      <header className={styles.headingRow}>
        <div><p className={styles.eyebrow}>Dispatch control</p><h1 className={styles.title}>Delivery route planning</h1><p className={styles.subtitle}>Standard routes run Tuesdays and Fridays, 10:00 AM–2:00 PM. Special stops can use any route date.</p></div>
        <div className={styles.toolbar}>
          <form className={styles.dateForm}><label htmlFor="route-date">Route date</label><input id="route-date" aria-label="Route date · Tulsa time" type="date" name="date" defaultValue={date} required /><button type="submit">Show</button></form>
          <button type="button" className={styles.toolbarButton} disabled title="Live Printavo refresh is not connected yet.">↻ Refresh Printavo</button>
          <button type="button" className={`${styles.toolbarButton} ${styles.toolbarPrimary}`} disabled title="Road-route optimization is not available yet.">✦ Optimize route</button>
        </div>
      </header>
      {message ? <p role={isError ? "alert" : "status"} className={`${styles.notice} ${isError ? styles.error : ""}`}>{message}</p> : null}
      {board.truncated ? <p role="alert" className={`${styles.notice} ${styles.error}`}>This view reached its stop limit. Some stops may be missing; ask an administrator to review the delivery workload.</p> : null}
      <TaskComposer date={date} locations={board.locations} />
      {upcoming.length ? <nav aria-label="Upcoming route dates" className={styles.upcoming}><span>Upcoming routes</span>{upcoming.map((value) => <Link key={value} href={`/delivery-planning?date=${value}`} aria-current={date === value ? "page" : undefined}>{value}</Link>)}</nav> : null}
      <section aria-label="Route summary" className={styles.metrics}>
        {[
          { label: "Selected route stops", value: board.selected.length, note: `${board.ready.length + board.attention.length} available for later` },
          { label: "Estimated route", value: "—", note: "Not calculated" },
          { label: "Loading checklist", value: `${loaded}/${board.selected.length}`, note: `${ordersPulled} ${ordersPulled === 1 ? "order" : "orders"} pulled` },
          { label: "Route efficiency", value: "—", note: "Optimization not available" },
        ].map((metric) => <div key={metric.label} className={styles.metric}><p className={styles.metricLabel}>{metric.label}</p><p className={styles.metricValue}>{metric.value}</p><p className={styles.metricNote}>{metric.note}</p></div>)}
      </section>
      <RouteWorkspace key={`${date}-${params.message || ""}-${initialQueue}`} date={date} initialQueue={initialQueue} stops={stopPreviews} routeUrl={routeUrl} queues={[
        { name: "selected", label: "Selected route", count: board.selected.length, content: board.selected.map((stop) => <StopCard key={stop.id} stop={stop} date={date} selected />) },
        { name: "ready", label: "Ready", count: readyStops.length, content: <ReadyQueue stops={readyStops} date={date} today={today} /> },
        { name: "attention", label: "Attention", count: board.attention.length, content: board.attention.map((stop) => <StopCard key={stop.id} stop={stop} date={date} attention />) },
      ]} />
      <section aria-label="Driver handoff" className={styles.handoff}>
        <div className={styles.handoffTop}>
          <div><p className={styles.eyebrow}>Driver handoff</p><h2>{board.selected.length}-stop Tulsa route</h2><p>{remainingLoading} {remainingLoading === 1 ? "stop still needs" : "stops still need"} a loading check. Starts and ends at Mythic Press.{board.route?.driver_name ? ` Driver: ${board.route.driver_name}.` : ""}</p></div>
          {routeUrl ? <a className={primaryClass} href={routeUrl} target="_blank" rel="noreferrer">Open driver route <span aria-hidden="true">↗</span></a> : <button type="button" className={primaryClass} disabled title="Add a stop with an address to open driving directions.">Open driver route ↗</button>}
        </div>
        <details className={styles.handoffDetails}>
          <summary>Driver, passenger, and vehicle details</summary>
          <form action={saveRoute} className={styles.handoffForm}>
            <input type="hidden" name="date" value={date} />
            <label>Driver<input className={fieldClass} name="driver" maxLength={150} defaultValue={board.route?.driver_name || ""} /></label>
            <label>Salesperson riding along<input className={fieldClass} name="salesperson" maxLength={150} defaultValue={board.route?.salesperson_name || ""} /></label>
            <label>Vehicle and handoff notes<textarea className={fieldClass} name="vehicle_notes" maxLength={2000} defaultValue={board.route?.vehicle_notes || ""} /></label>
            <PendingSubmitButton className={primaryClass} pendingLabel="Saving…">Save handoff</PendingSubmitButton>
          </form>
        </details>
      </section>
    </div>
  );
}
