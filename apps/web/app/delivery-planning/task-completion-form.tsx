"use client";

import { useActionState, useState } from "react";
import { PendingSubmitButton } from "@/app/components/pending-submit-button";
import { completeDeliveryTask, completeDriverDeliveryTask } from "./actions";
import styles from "./delivery-desk.module.css";

export function TaskCompletionForm({ stopId, driver = false }: { stopId: string; driver?: boolean }) {
  const [state, action] = useActionState(driver ? completeDriverDeliveryTask : completeDeliveryTask, { message: "" });
  const [notes, setNotes] = useState("");
  return <form action={action} className={styles.editForm} onReset={event => event.preventDefault()}>
    <input name="stop_id" type="hidden" value={stopId} />
    <label>Completion notes<textarea className={styles.field} name="notes" value={notes} onChange={event => setNotes(event.target.value)} maxLength={2000} /></label>
    <p>Record completion for this task. It will leave active work and remain in this run’s manifest and completion history.</p>
    <PendingSubmitButton className={styles.primary} pendingLabel="Completing…" disabled={!!state.message && !state.error}>Mark complete</PendingSubmitButton>
    {state.message ? <p role={state.error ? "alert" : "status"} className={state.error ? styles.formError : styles.formStatus}>{state.message}</p> : null}
  </form>;
}
