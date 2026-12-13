"use client";

import { useActionState, useId, useState } from "react";
import { PendingSubmitButton } from "@/app/components/pending-submit-button";
import { updateStopAddress, updateDriverStopAddress } from "./actions";
import { DeliveryAddressInput } from "./delivery-address-input";
import styles from "./delivery-desk.module.css";

export function StopAddressForm({ stopId, initialAddress, required, printavo, driver = false }: { stopId: string; initialAddress: string; required: boolean; printavo: boolean; driver?: boolean }) {
  const [address, setAddress] = useState(initialAddress);
  const [state, action] = useActionState(driver ? updateDriverStopAddress : updateStopAddress, { message: "" });
  const helpId = useId();
  return <form action={action} className={styles.editForm} onReset={(event) => event.preventDefault()}>
    <input type="hidden" name="stop_id" value={stopId} />
    <label>Delivery address · {required ? "required" : "optional"}<DeliveryAddressInput value={address} onChange={setAddress} required={required} helpId={helpId} /></label>
    <p id={helpId}>Include a street number and street, city, state, and ZIP. Use commas to separate the street and city.{!required ? " Leave empty for a checklist-only task." : ""} Saving checks the destination with Google and calculates its zone. If verification fails, your saved destination stays unchanged.{printavo ? " This changes this stop only; the Printavo order is unchanged." : ""}</p>
    <PendingSubmitButton className={styles.primary} pendingLabel="Verifying…">Save and verify address</PendingSubmitButton>
    {state.message ? <p role={state.error ? "alert" : "status"} className={state.error ? styles.formError : styles.formStatus}>{state.message}</p> : null}
  </form>;
}
