"use client";

import { useActionState } from "react";
import { PendingSubmitButton } from "@/app/components/pending-submit-button";
import { updateStopAddress } from "./actions";
import styles from "./delivery-desk.module.css";

export function VerifyAddressButton({ stopId, address }: { stopId: string; address: string }) {
  const [state, action] = useActionState(updateStopAddress, { message: "" });
  return <form action={action} className={styles.verifyForm}>
    <input type="hidden" name="stop_id" value={stopId} />
    <input type="hidden" name="address" value={address} />
    <PendingSubmitButton className={styles.verifyButton} pendingLabel="Verifying…">Verify address</PendingSubmitButton>
    {state.message ? <p role={state.error ? "alert" : "status"} className={state.error ? styles.formError : styles.formStatus}>{state.message}</p> : null}
  </form>;
}
