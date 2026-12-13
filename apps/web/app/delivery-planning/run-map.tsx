"use client";

import type { DeliveryStop, RoutePlan } from "@/lib/delivery/data";
import { directionsUrl, hasVerifiedDestination, HEADQUARTERS, STATIC_MAP_STOP_LIMIT } from "@/lib/delivery/policy";
import { DeliveryMap } from "./delivery-map";
import styles from "./delivery-desk.module.css";

export function RunMap({ run, jobs, focused }: { run: RoutePlan | null; jobs: DeliveryStop[]; focused?: DeliveryStop | null }) {
  const pending = jobs.filter(job => !job.delivery_proofs);
  const destinations = focused ? [focused] : pending;
  const mapped = destinations.filter(hasVerifiedDestination);
  const date = run?.delivery_date || focused?.delivery_routes?.delivery_date || "2000-01-01";
  const params = new URLSearchParams({ date, v: mapped.slice(0, STATIC_MAP_STOP_LIMIT).map(job => `${job.id}:${job.updated_at}`).join("|") });
  if (focused) params.set("stop", focused.id);
  else if (run) params.set("run", run.id);
  const caption = focused ? focused.overview : `${run?.run_name || "Headquarters"} · ${Math.min(mapped.length, STATIC_MAP_STOP_LIMIT)} verified destinations${mapped.length > STATIC_MAP_STOP_LIMIT ? ` of ${mapped.length}` : ""}`;
  const directions = focused?.address ? `https://www.google.com/maps/search/?${new URLSearchParams({ api: "1", query: focused.address })}` : directionsUrl(pending.map(job => job.address || ""));
  const fallback = `https://www.google.com/maps/search/?${new URLSearchParams({ api: "1", query: HEADQUARTERS })}`;
  return <section className={styles.runMap} aria-label="Run map preview">
    <div className={styles.mapToolbar}><div className={styles.legend}><span><i style={{ background: "#358a63" }} />Zone A</span><span><i style={{ background: "#3685a4" }} />Zone B</span><span><i style={{ background: "#d37b36" }} />Zone C</span></div><a href={directions || fallback} target="_blank" rel="noreferrer" className={styles.button}>Open Google Maps ↗</a></div>
    <div className={styles.runMapSurface}><DeliveryMap key={params.toString()} url={`/delivery-planning/map?${params}`} description={`Google road map: ${caption}. Destination pins, not an optimized driving path.`} /></div>
    <p className={styles.plannerHelp}>{caption}. {destinations.some(job => job.address && !hasVerifiedDestination(job)) ? "Verify remaining addresses to show their pins. " : ""}Directions start and end at Mythic Press.</p>
  </section>;
}
