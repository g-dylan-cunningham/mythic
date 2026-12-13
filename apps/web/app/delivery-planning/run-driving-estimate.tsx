"use client";

import { useEffect, useState } from "react";
import { drivingDuration, runEstimateSchema, type RunEstimate } from "@/lib/delivery/run-summary";
import styles from "./delivery-desk.module.css";

export function RunDrivingEstimate({ runId }: { runId: string }) {
  const [estimate, setEstimate] = useState<RunEstimate | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(`/delivery-planning/run-estimate?${new URLSearchParams({ run: runId })}`, { cache: "no-store", signal: controller.signal });
        const body = await response.json();
        const parsed = runEstimateSchema.safeParse(body);
        if (!response.ok || !parsed.success) throw new Error(typeof body.message === "string" ? body.message : "Driving estimate could not be loaded.");
        if (!controller.signal.aborted) { setEstimate(parsed.data); setError(""); }
      } catch (reason) { if (!controller.signal.aborted) setError(reason instanceof Error && reason.message.startsWith("Google ") ? reason.message : "Driving estimate could not be loaded. Try again."); }
    }
    void load();
    return () => controller.abort();
  }, [runId, attempt]);
  if (error) return <span title={error}>Driving time unavailable <button className={styles.estimateRetry} type="button" aria-label="Retry driving estimate" onClick={event => { event.preventDefault(); event.stopPropagation(); setError(""); setAttempt(value => value + 1); }}>Retry</button></span>;
  if (!estimate) return <span aria-live="polite">Estimating drive…</span>;
  if (estimate.kind === "none") return <span>No driving stops</span>;
  if (estimate.kind === "unverified") return <span>Verify {estimate.count} {estimate.count === 1 ? "address" : "addresses"} to estimate driving</span>;
  if (estimate.kind === "limit") return <span>Driving estimate supports up to 25 destinations</span>;
  return <span title="Typical driving time for the whole run, in listed stop order, returning to Mythic Press. Excludes time at stops and live traffic.">~{drivingDuration(estimate.minutes)} driving · {estimate.miles} mi <span className={styles.googleAttribution}>Google Maps</span></span>;
}
