import Link from "next/link";
import { getDeliveryBoard } from "@/lib/delivery/data";
import { businessDate, directionsUrl, isDate } from "@/lib/delivery/policy";
import { displayDay, displayDeparture } from "@/lib/delivery/planning";
import { createClient } from "@/utils/supabase/server";
import { SetupNotice } from "../components";
import { StopDetails } from "../stop-card";
import { LoadingCheck, RefreshDelivery } from "../checklist-controls";
import { getCurrentProfile } from "@/lib/auth/current-profile";
import { canViewOrderDetails } from "@/lib/features/feature-flags";
import { orderDetailHref } from "@/lib/delivery/order-links";
import styles from "../delivery-desk.module.css";

export default async function DriverChecklist({ searchParams }: { searchParams: Promise<{ date?: string; run?: string }> }) {
  const params = await searchParams;
  const { profile } = await getCurrentProfile();
  const date = typeof params.date === "string" && isDate(params.date) ? params.date : businessDate();
  const board = await getDeliveryBoard(await createClient(), date, params.run);
  if (!board.ok) return <SetupNotice />;
  const dayRuns = board.routes.filter(run => run.delivery_date === date);
  const run = board.route;
  const pending = board.selectedAll.filter(job => !job.delivery_proofs);
  const directions = directionsUrl(pending.map(job => job.address || ""));
  return <div className={styles.page}>
    <header className={styles.planningHeading}><div><p className={styles.eyebrow}>Driver handoff</p><h1 className={styles.title}>My delivery runs</h1><p className={styles.subtitle}>{displayDay(date)} · Tulsa time. Refresh to see the latest saved plan.</p></div><RefreshDelivery /></header>
    <form className={styles.planningDateForm}><label>Delivery date<input name="date" type="date" defaultValue={date} required /></label><button className={styles.button}>Show runs</button></form>
    <nav className={styles.driverRuns} aria-label="Runs on this day">{dayRuns.map(item => <Link key={item.id} href={`/delivery-planning/driver?${new URLSearchParams({ date, run: item.id })}`} aria-current={run?.id === item.id ? "page" : undefined}><strong>{item.run_name}</strong><span>{displayDeparture(item.departure_time)}</span></Link>)}</nav>
    {!run ? <section className={styles.inboxPanel}><p className={styles.emptyPlanner}>{params.run ? "This run is no longer on this date. Choose a run above or return to Planning." : "No delivery runs are scheduled for this day."}</p><Link href={`/delivery-planning?date=${date}`} className={styles.textAction}>Open Planning</Link></section> : <section className={styles.driverManifest} aria-label={`${run.run_name} checklist`}>
      <header className={styles.driverManifestHeader}><div><p className={styles.eyebrow}>{displayDeparture(run.departure_time)} departure</p><h2>{run.run_name}</h2><p>{run.driver_name || "Driver unassigned"}{run.salesperson_name ? ` · With ${run.salesperson_name}` : ""}</p><p>{pending.filter(job => job.loaded).length}/{pending.length} remaining jobs loaded · {board.selectedAll.length - pending.length} completed</p></div>{directions ? <a href={directions} target="_blank" rel="noreferrer" className={styles.primary}>Open driver route ↗</a> : null}</header>
      {run.vehicle_notes ? <p className={styles.driverHandoffNote}>{run.vehicle_notes}</p> : null}
      {board.selectedAll.length ? board.selectedAll.sort((a, b) => (a.route_position ?? Number.MAX_SAFE_INTEGER) - (b.route_position ?? Number.MAX_SAFE_INTEGER)).map((job, index) => <article key={job.id} className={styles.driverJob}>
        <div className={styles.driverJobTitle}><span>{index + 1}</span><h3>{job.printavo_order_id && canViewOrderDetails(profile) ? <Link className={styles.orderTitleLink} href={orderDetailHref(job.printavo_order_id, date, run.id)}>{job.overview}</Link> : job.overview}</h3>{job.delivery_proofs ? <span className={styles.doneBadge}>Completed</span> : null}</div>
        <p>{job.address || "Checklist task · no destination"}</p><div className={styles.plannerJobMeta}>{job.carton_count !== null ? <span>{job.carton_count} cartons</span> : null}{job.time_window ? <span>{job.time_window}</span> : null}</div>
        {job.contact_name || job.contact_phone ? <p>Contact: {job.contact_name}{job.contact_phone ? <> · <a href={`tel:${job.contact_phone.replace(/[^+\d]/g, "")}`}>{job.contact_phone}</a></> : null}</p> : null}
        {job.driver_instructions ? <p className={styles.driverInstructions}>{job.driver_instructions}</p> : null}
        {!job.delivery_proofs ? <><div className={styles.plannerJobActions}><LoadingCheck id={job.id} loaded={job.loaded} updatedAt={job.updated_at} />{job.address ? <a className={styles.button} href={`https://www.google.com/maps/search/?${new URLSearchParams({ api: "1", query: job.address })}`} target="_blank" rel="noreferrer">Navigate ↗</a> : null}</div><StopDetails stop={job} date={date} driver />{job.source_kind === "printavo" ? <p className={styles.plannerHelp}>Printavo delivery completion still requires the planned photo/signature capture workflow.</p> : null}</> : <Link href="/delivery-planning/history" className={styles.textAction}>View delivery history</Link>}
      </article>) : <p className={styles.emptyPlanner}>This run has no jobs yet.</p>}
    </section>}
  </div>;
}
