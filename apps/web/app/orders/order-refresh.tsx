"use client";

import { useActionState } from "react";
import { refreshOrderFromPrintavo } from "./refresh-actions";
import { formatSnapshotTime } from "@/lib/printavo/operations-orders";
import styles from "./orders.module.css";

export function OrderRefresh({ orderId }: { orderId: number }) {
  const [state, action, pending] = useActionState(refreshOrderFromPrintavo, { message: "" });
  return <form action={action} className={styles.refreshForm}>
    <input type="hidden" name="order_id" value={orderId} />
    <button className={styles.button} disabled={pending} title="Check this order in Printavo and save changes in Mythic. This does not update Printavo or change its delivery schedule.">{pending ? "Checking Printavo…" : "Refresh from Printavo"}</button>
    {state.message ? <p className={state.error ? styles.warning : styles.muted} role={state.error ? "alert" : "status"}>{state.message}{state.checkedAt ? <> Last checked {formatSnapshotTime(state.checkedAt)}.</> : null}</p> : null}
  </form>;
}
