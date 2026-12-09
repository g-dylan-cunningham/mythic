import { PendingSubmitButton } from "@/app/components/pending-submit-button";
import type { DeliveryStop } from "@/lib/delivery/data";
import { businessDate, hasVerifiedDestination } from "@/lib/delivery/policy";
import { deliveryAddressError } from "@/lib/delivery/address";
import { completeTask, scheduleStop, unscheduleStop, updateStop } from "./actions";
import { buttonClass, fieldClass, primaryClass } from "./components";
import { StopFocusButton, StopFrame } from "./route-workspace";
import { StopDetailsForm } from "./stop-details-form";
import { StopAddressForm } from "./stop-address-form";
import { VerifyAddressButton } from "./verify-address-button";
import styles from "./delivery-desk.module.css";

function HiddenStop({ id, date, queue }: { id: string; date: string; queue?: string }) {
  return <><input type="hidden" name="stop_id" value={id} /><input type="hidden" name="date" value={date} />{queue ? <input type="hidden" name="queue" value={queue} /> : null}</>;
}

export function StopCard({ stop, date, selected = false, attention = false }: { stop: DeliveryStop; date: string; selected?: boolean; attention?: boolean }) {
  const scheduled = stop.delivery_routes?.delivery_date;
  const missed = scheduled && scheduled < businessDate();
  const verified = hasVerifiedDestination(stop);
  return (
    <StopFrame id={stop.id}>
      <div className={styles.stopHeader}>
        <div><p className={styles.eyebrow}>{stop.source_kind === "printavo" ? `Printavo #${stop.visual_id || stop.printavo_order_id}` : `${stop.stop_type} · ${stop.source_kind === "manual" ? "Manual" : "Task"}`}</p><h3>{stop.overview}</h3></div>
        <span className={`${styles.loadBadge} ${stop.loaded ? styles.loaded : ""}`}>{stop.loaded ? "Loaded" : "Not loaded"}</span>
      </div>
      <p className={styles.stopAddress}>{stop.address || "No address · checklist only"}</p>
      {stop.address && !verified ? <p className={styles.stopWarning}>{stop.address_error || "Unverified address · choose Verify address to calculate its delivery zone."}</p> : null}
      {stop.salesperson_name ? <p className={styles.stopNote}>Salesperson: {stop.salesperson_name}</p> : null}
      {stop.other_details ? <p className={`${styles.stopNote} whitespace-pre-wrap`}>{stop.other_details}</p> : null}
      <div className={styles.stopMeta}>
        {verified ? <><span className={styles.zoneBadge} data-zone={stop.zone}>Zone {stop.zone}</span><span>{stop.round_trip_miles} mi / {stop.round_trip_minutes} min estimated round trip</span></> : null}
        {stop.carton_count !== null ? <span>{stop.carton_count} cartons</span> : null}
        {stop.time_window ? <span>{stop.time_window}</span> : null}
        {scheduled ? <span>{missed ? "Missed: " : "Scheduled: "}{scheduled}</span> : null}
      </div>
      {attention ? <p className={styles.stopWarning}>{stop.address_error || "Confirm the address and customer pickup/delivery preference."}</p> : null}
      <div className={styles.stopActions}>
        {selected ? <form action={unscheduleStop}><HiddenStop id={stop.id} date={date} /><PendingSubmitButton className={buttonClass} pendingLabel="Removing…">Remove from route</PendingSubmitButton></form> : <form action={scheduleStop}><HiddenStop id={stop.id} date={date} /><PendingSubmitButton className={primaryClass} disabled={attention || date < businessDate()} pendingLabel="Scheduling…">{attention ? "Resolve first" : "+ Add to route"}</PendingSubmitButton></form>}
        <StopFocusButton id={stop.id} overview={stop.overview} />
        {stop.address && !verified && !deliveryAddressError(stop.address, true) ? <VerifyAddressButton stopId={stop.id} address={stop.address} /> : null}
        {stop.address ? <a href={`https://www.google.com/maps/search/?${new URLSearchParams({ api: "1", query: stop.address })}`} className={buttonClass} target="_blank" rel="noreferrer">Open map ↗</a> : null}
      </div>
      <StopDetails stop={stop} date={date} />
    </StopFrame>
  );
}

export function StopDetails({ stop, date, queue, modal = false }: { stop: DeliveryStop; date: string; queue?: string; modal?: boolean }) {
  return (
    <>
      {modal ? <StopEditor stop={stop} date={date} queue={queue} modal /> : null}
      <details className={styles.stopDetails}>
        <summary>Delivery address</summary>
        <StopAddressForm stopId={stop.id} initialAddress={stop.address || ""} required={stop.source_kind === "printavo" || stop.stop_type === "delivery"} printavo={stop.source_kind === "printavo"} />
      </details>
      {!modal ? <details className={styles.stopDetails}>
        <summary>Loading and stop details</summary>
        <StopEditor stop={stop} date={date} queue={queue} />
      </details> : null}
      {stop.source_kind !== "printavo" ? <details className={styles.stopDetails}>
        <summary>Complete this task</summary>
        <form action={completeTask} className={styles.editForm}>
          <HiddenStop id={stop.id} date={date} queue={queue} />
          <label>Completion notes<textarea className={fieldClass} name="notes" maxLength={2000} /></label>
          <p>This records completion and removes the task from active routes.</p>
          <PendingSubmitButton className={primaryClass} pendingLabel="Completing…">Mark complete</PendingSubmitButton>
        </form>
      </details> : null}
    </>
  );
}

function StopEditor({ stop, date, queue, modal = false }: { stop: DeliveryStop; date: string; queue?: string; modal?: boolean }) {
  if (modal) return <StopDetailsForm stopId={stop.id} date={date} initialValues={{
    type: stop.stop_type, cartons: stop.carton_count === null ? "" : String(stop.carton_count),
    window: stop.time_window || "", contact: stop.contact_name || "", phone: stop.contact_phone || "",
    salesperson: stop.salesperson_name || "", instructions: stop.driver_instructions || "",
    details: stop.other_details || "", loaded: stop.loaded,
  }} />;
  const fields = <>
    <HiddenStop id={stop.id} date={date} queue={queue} />
    <div className={styles.editGrid}>
      <label>Stop type<select className={fieldClass} name="type" defaultValue={stop.stop_type}><option value="errand">Errand / operational stop</option><option value="pickup">Pickup</option><option value="sales">Sales visit</option><option value="delivery">Delivery</option></select></label>
      <label>Cartons / items<input className={fieldClass} type="number" name="cartons" min="0" max="100000" defaultValue={stop.carton_count ?? ""} /></label>
      <label>Time window<input className={fieldClass} name="window" placeholder="e.g. Before 3 PM" maxLength={150} defaultValue={stop.time_window || ""} /></label>
      <label>Contact name<input className={fieldClass} name="contact" maxLength={150} defaultValue={stop.contact_name || ""} /></label>
      <label>Contact phone<input className={fieldClass} name="phone" type="tel" maxLength={80} defaultValue={stop.contact_phone || ""} /></label>
      <label>Assigned salesperson<input className={fieldClass} name="salesperson" maxLength={150} defaultValue={stop.salesperson_name || ""} /></label>
    </div>
    <label>Driver instructions<textarea className={fieldClass} name="instructions" maxLength={2000} defaultValue={stop.driver_instructions || ""} /></label>
    <details className={styles.otherDetailsEditor}><summary>Other task details</summary><label>Other details<textarea className={fieldClass} name="details" maxLength={2000} defaultValue={stop.other_details || ""} /></label></details>
    <div className={styles.stopActions}>
      <label className={styles.loadedCheckbox}><input type="checkbox" name="loaded" defaultChecked={stop.loaded} />Loaded and ready</label>
      <div><PendingSubmitButton className={primaryClass} pendingLabel="Saving…">Save details</PendingSubmitButton></div>
    </div>
  </>;
  return <form action={updateStop} className={styles.editForm}>{fields}</form>;
}
