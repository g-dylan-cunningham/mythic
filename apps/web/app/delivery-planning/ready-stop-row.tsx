"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { PendingSubmitButton } from "@/app/components/pending-submit-button";
import { hasVerifiedDestination, nextRouteDate } from "@/lib/delivery/policy";
import { deliveryAddressError } from "@/lib/delivery/address";
import { archiveStop, scheduleStop } from "./actions";
import { useStopSelection } from "./route-workspace";
import { VerifyAddressButton } from "./verify-address-button";
import styles from "./delivery-desk.module.css";

type ReadyStop = {
  id: string;
  overview: string;
  address: string | null;
  place_id: string | null;
  zone: string | null;
  address_error: string | null;
  round_trip_miles: number | null;
  round_trip_minutes: number | null;
  stop_type: string;
  salesperson_name: string | null;
  other_details: string | null;
  driver_instructions: string | null;
  contact_name: string | null;
  scheduled: string | null;
  canDelete: boolean;
  requiresAddress: boolean;
};

function formatDate(date: string) {
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));
}

export function ReadyStopRow({ stop, date, today, children }: { stop: ReadyStop; date: string; today: string; children: ReactNode }) {
  const selection = useStopSelection();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [detailsSession, setDetailsSession] = useState(0);
  const [scheduledDate, setScheduledDate] = useState(stop.scheduled && stop.scheduled >= today ? stop.scheduled : date < today ? today : date);
  const dialog = useRef<HTMLDialogElement>(null);
  const detailsDialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const active = selection?.id === stop.id;
  const details = stop.other_details || stop.driver_instructions || (stop.contact_name ? `Contact: ${stop.contact_name}` : "—");
  const tuesday = nextRouteDate(today, 2);
  const friday = nextRouteDate(today, 5);
  const addressError = deliveryAddressError(stop.address || "", stop.requiresAddress);
  const verified = hasVerifiedDestination(stop);

  return (
    <article aria-label={stop.overview} className={`${styles.readyRow} ${active ? styles.readyRowActive : ""}`}>
      <div className={styles.readySummary}>
        <button type="button" className={styles.readySelect} aria-label={`Select ${stop.overview}`} aria-pressed={active} onClick={() => selection?.select(stop.id)}><span aria-hidden="true">{active ? "●" : "·"}</span></button>
        <div className={styles.readyOverview}>
          <p className={styles.readyLabel}>Task overview</p>
          <h3 title={stop.overview}>{stop.overview}</h3>
        </div>
        <div className={styles.readySalesperson}>
          <p className={styles.readyLabel}>Salesperson</p>
          <p className={styles.readyValue} title={stop.salesperson_name || undefined}>{stop.salesperson_name || "—"}</p>
        </div>
        <div className={styles.readyOther}>
          <p className={styles.readyLabel}>Other details</p>
          <p className={styles.readyValue} title={details}>{details}</p>
        </div>
        <div className={styles.readyBadges}>
          <span className={styles.readyAddress} title={stop.address || undefined}>{stop.address || "No mapped address"}</span>
          <span className={styles.readyType}>{stop.stop_type === "sales" ? "Sales visit" : stop.stop_type}</span>
          {addressError ? <span className={styles.readyUnverified} id={`${id}-address-help`}>Complete address in Show details → Delivery address</span> : stop.address && !verified ? <span className={styles.readyUnverified}>Unverified</span> : null}
          {verified ? <><span className={styles.zoneBadge} data-zone={stop.zone}>Zone {stop.zone}</span><span>{stop.round_trip_miles} mi · {stop.round_trip_minutes} min round trip</span></> : null}
          {stop.scheduled ? <span className={styles.readyScheduleBadge}>{stop.scheduled < today ? "Missed" : "Scheduled"}: {stop.scheduled}</span> : null}
        </div>
        <div className={styles.readyActions}>
          <button type="button" className={styles.scheduleButton} aria-label={`${stop.scheduled ? "Reschedule" : "Schedule"} ${stop.overview}`} aria-haspopup="dialog" disabled={!!addressError} title={addressError || undefined} aria-describedby={addressError ? `${id}-address-help` : undefined} onClick={() => { selection?.select(stop.id); dialog.current?.showModal(); }}>{stop.scheduled ? "Reschedule" : "Schedule"}</button>
          <button type="button" className={styles.readyTextButton} aria-haspopup="dialog" aria-controls={`${id}-details`} onClick={() => { setDetailsSession((current) => current + 1); selection?.select(stop.id); detailsDialog.current?.showModal(); }}>Show details</button>
          {stop.address && !addressError && !verified ? <VerifyAddressButton stopId={stop.id} address={stop.address} /> : null}
          {stop.canDelete ? <button type="button" className={`${styles.readyTextButton} ${styles.deleteButton}`} aria-label={`Delete ${stop.overview}`} aria-expanded={confirmDelete} aria-controls={`${id}-delete`} onClick={() => { setConfirmDelete(!confirmDelete); selection?.select(stop.id); }}>Delete</button> : null}
        </div>
      </div>
      {confirmDelete ? <div id={`${id}-delete`} role="group" aria-label={`Confirm deletion of ${stop.overview}`} className={styles.deleteConfirmation}>
        <p>Delete this task from delivery planning?</p>
        <form action={archiveStop}>
          <input type="hidden" name="stop_id" value={stop.id} />
          <input type="hidden" name="date" value={date} />
          <input type="hidden" name="confirm_delete" value="yes" />
          <button type="button" className={styles.button} onClick={() => setConfirmDelete(false)}>Cancel</button>
          <PendingSubmitButton className={styles.confirmDeleteButton} pendingLabel="Deleting…">Confirm delete</PendingSubmitButton>
        </form>
      </div> : null}
      <dialog ref={detailsDialog} id={`${id}-details`} aria-labelledby={`${id}-details-title`} className={styles.detailsDialog}>
        <header className={styles.detailsDialogHeader}>
          <div><p className={styles.eyebrow}>Route stop details</p><h3 id={`${id}-details-title`}>{stop.overview}</h3><p className={styles.detailsDialogAddress}>{stop.address || "Address not added"}</p></div>
          <button type="button" aria-label="Close stop details" className={styles.detailsDialogClose} onClick={() => detailsDialog.current?.close()}>×</button>
        </header>
        <div key={detailsSession} className={styles.detailsDialogBody}>{children}</div>
      </dialog>
      <dialog ref={dialog} aria-labelledby={`${id}-schedule-title`} aria-describedby={`${id}-schedule-description`} className={styles.scheduleDialog}>
        <div className={styles.scheduleDialogHeading}><h3 id={`${id}-schedule-title`}>Schedule stop</h3><button type="button" aria-label="Close scheduling" className={styles.dialogClose} onClick={() => dialog.current?.close()}>×</button></div>
        <p id={`${id}-schedule-description`}>{stop.overview}</p>
        <form action={scheduleStop} className={styles.scheduleForm}>
          <input type="hidden" name="stop_id" value={stop.id} />
          <div className={styles.scheduleShortcuts}>
            <button type="button" aria-pressed={scheduledDate === tuesday} onClick={() => setScheduledDate(tuesday)}><strong>{tuesday === today ? "Today · Tuesday" : "Next Tuesday"}</strong><span>{formatDate(tuesday)}</span></button>
            <button type="button" aria-pressed={scheduledDate === friday} onClick={() => setScheduledDate(friday)}><strong>{friday === today ? "Today · Friday" : "Next Friday"}</strong><span>{formatDate(friday)}</span></button>
          </div>
          <label className={styles.label}>Route date · or choose a special date<input className={styles.field} type="date" name="date" min={today} value={scheduledDate} onChange={(event) => setScheduledDate(event.target.value)} required /></label>
          <p>Standard runs are Tuesday and Friday, 10:00 AM–2:00 PM. Route dates use Tulsa time.</p>
          <div className={styles.scheduleDialogActions}><button type="button" className={styles.button} onClick={() => dialog.current?.close()}>Cancel</button><PendingSubmitButton className={styles.primary} disabled={!scheduledDate || scheduledDate < today} pendingLabel="Scheduling…">Schedule stop</PendingSubmitButton></div>
        </form>
      </dialog>
    </article>
  );
}
