"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import styles from "./printavo-fetch.module.css";

export function ReloadFetchResults() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return <button type="button" className={`${styles.textLink} ${styles.reloadButton}`} disabled={pending}
    onClick={() => startTransition(() => router.refresh())}>
    {pending ? "Reloading saved results…" : "↻ Reload saved results"}
  </button>;
}
