"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setDriverDeliveryLoaded } from "./actions";
import styles from "./delivery-desk.module.css";

export function RefreshDelivery() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return <button className={styles.button} disabled={pending} onClick={() => startTransition(() => router.refresh())}>{pending ? "Refreshing…" : "↻ Refresh checklist"}</button>;
}

export function LoadingCheck({ id, loaded, updatedAt }: { id: string; loaded: boolean; updatedAt: string }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  return <div><label className={styles.inlineLoaded}><input type="checkbox" checked={loaded} disabled={pending} onChange={event => {
    const next = event.target.checked;
    startTransition(async () => { const result = await setDriverDeliveryLoaded(id, updatedAt, next); setError(result.error ? result.message : ""); });
  }} />{pending ? "Saving…" : "Loaded and checked"}</label>{error ? <p role="alert" className={styles.formError}>{error}</p> : null}</div>;
}
