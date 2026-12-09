"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { PendingSubmitButton } from "@/app/components/pending-submit-button";
import { saveStopDetails } from "./actions";
import { DialogCloseButton } from "./dialog-close-button";
import styles from "./delivery-desk.module.css";

type EditorValues = { type: string; cartons: string; window: string; contact: string; phone: string; salesperson: string; instructions: string; details: string; loaded: boolean };

export function StopDetailsForm({ initialValues, stopId, date }: { initialValues: EditorValues; stopId: string; date: string }) {
  const [state, action] = useActionState(saveStopDetails, { message: "" });
  const [values, setValues] = useState(initialValues);
  const form = useRef<HTMLFormElement>(null);

  function change(field: keyof EditorValues, value: string | boolean) {
    setValues((current) => ({ ...current, [field]: value }));
  }

  useEffect(() => {
    if (state.message && !state.error) form.current?.closest("dialog")?.close();
  }, [state]);

  return <form ref={form} action={action} className={styles.modalEditForm} onReset={(event) => event.preventDefault()}>
    <input type="hidden" name="stop_id" value={stopId} />
    <input type="hidden" name="date" value={date} />
    <div className={styles.modalEditGrid}>
      <label>Stop type<select className={styles.field} name="type" value={values.type} onChange={(event) => change("type", event.target.value)}><option value="errand">Errand / operational stop</option><option value="pickup">Pickup</option><option value="sales">Sales visit</option><option value="delivery">Delivery</option></select></label>
      <label>Cartons / items<input className={styles.field} type="number" name="cartons" min="0" max="100000" value={values.cartons} onChange={(event) => change("cartons", event.target.value)} /></label>
      <label>Time window<input className={styles.field} name="window" placeholder="e.g. Before 3 PM" maxLength={150} value={values.window} onChange={(event) => change("window", event.target.value)} /></label>
      <label>Contact name<input className={styles.field} name="contact" maxLength={150} value={values.contact} onChange={(event) => change("contact", event.target.value)} /></label>
      <label>Contact phone<input className={styles.field} name="phone" type="tel" maxLength={80} value={values.phone} onChange={(event) => change("phone", event.target.value)} /></label>
      <label>Assigned salesperson<input className={styles.field} name="salesperson" maxLength={150} value={values.salesperson} onChange={(event) => change("salesperson", event.target.value)} /></label>
    </div>
    <label>Driver instructions<textarea className={styles.field} name="instructions" maxLength={2000} value={values.instructions} onChange={(event) => change("instructions", event.target.value)} /></label>
    <details className={styles.otherDetailsEditor}><summary>Other task details</summary><label>Other details<textarea className={styles.field} name="details" maxLength={2000} value={values.details} onChange={(event) => change("details", event.target.value)} /></label></details>
    <div className={styles.modalEditFooter}>
      <label className={styles.loadedCheckbox}><input type="checkbox" name="loaded" checked={values.loaded} onChange={(event) => change("loaded", event.target.checked)} />Loaded and ready</label>
      <div><DialogCloseButton className={styles.button}>Cancel</DialogCloseButton><PendingSubmitButton className={styles.primary} pendingLabel="Saving…">Save details</PendingSubmitButton></div>
    </div>
    {state.error ? <p role="alert" className={styles.formError}>{state.message}</p> : null}
  </form>;
}
