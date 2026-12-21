"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { PendingSubmitButton } from "@/app/components/pending-submit-button";
import { deliveryRunName, runQualifier } from "@/lib/delivery/run-names";
import { STANDARD_DELIVERY_SCHEDULE } from "@/config/delivery-schedule";
import { DeliveryDateChoices } from "./delivery-date-choices";
import type { RoutePlan } from "@/lib/delivery/data";
import type { PlannerActionState } from "@/lib/delivery/planning";
import { saveDeliveryRun } from "./actions";
import styles from "./delivery-desk.module.css";

export function RunEditor({ run, date, today, onSaved, onCancel }: { run: RoutePlan | null; date: string; today: string; onSaved: (state: PlannerActionState) => void; onCancel: () => void }) {
  const [runDate, setRunDate] = useState(run?.delivery_date || date);
  const [qualifier, setQualifier] = useState(run?.run_qualifier ?? runQualifier(run?.run_name ?? ""));
  const [state, action] = useActionState(saveDeliveryRun, { message: "" });
  const notified = useRef<PlannerActionState | null>(null);
  useEffect(() => {
    if (state.routeId && state !== notified.current) { notified.current = state; onSaved(state); }
  }, [state, onSaved]);
  return <form action={action} onReset={event => event.preventDefault()} className={styles.runEditor}>
    <input type="hidden" name="run_id" value={run?.id || ""} />
    <input type="hidden" name="expected" value={run?.updated_at || ""} />
    <DeliveryDateChoices name="date" today={today} value={runDate} onChange={setRunDate} />
    <p className={styles.plannerHelp}>Run name: <strong>{deliveryRunName(runDate, qualifier)}</strong></p>
    <label>Qualifier (optional)<input name="run_qualifier" className={styles.field} maxLength={60} value={qualifier} onChange={event => setQualifier(event.target.value)} placeholder="e.g. Morning, Afternoon, or Second run" autoFocus /></label>
    <div className={styles.runEditorGrid}>
      <label>Departure time<input name="departure_time" className={styles.field} type="time" defaultValue={run?.departure_time.slice(0, 5) || STANDARD_DELIVERY_SCHEDULE.departureTime} required /></label>
      <label>Driver<input name="driver" className={styles.field} maxLength={150} defaultValue={run?.driver_name || ""} /></label>
      <label>Salesperson riding along<input name="salesperson" className={styles.field} maxLength={150} defaultValue={run?.salesperson_name || ""} /></label>
    </div>
    <label>Vehicle and handoff notes<textarea name="vehicle_notes" className={styles.field} maxLength={2000} defaultValue={run?.vehicle_notes || ""} /></label>
    {run ? <p className={styles.plannerHelp}>Changing the date moves this run with all its jobs and clears loading checks. A run containing completed jobs keeps its original day.</p> : <p className={styles.plannerHelp}>Create another departure on any day. Jobs are assigned separately from the unscheduled inbox.</p>}
    {state.error ? <p role="alert" className={styles.formError}>{state.message}</p> : null}
    <div className={styles.dialogActions}><button type="button" className={styles.button} onClick={onCancel}>Cancel</button><PendingSubmitButton className={styles.primary} pendingLabel="Saving run…">{run ? "Save run" : "Create run"}</PendingSubmitButton></div>
  </form>;
}
