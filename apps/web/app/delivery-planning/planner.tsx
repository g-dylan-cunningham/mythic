"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useRef, useState, useTransition, type ReactNode } from "react";
import type { DeliveryStop, RoutePlan } from "@/lib/delivery/data";
import { hasVerifiedDestination, isDate } from "@/lib/delivery/policy";
import { defaultScheduleDate, preferredRunId } from "@/lib/delivery/standard-schedule";
import { displayDay, displayDeparture, revealPlanningDate, shiftDate, type JobMove, type PlannerActionState } from "@/lib/delivery/planning";
import { archiveDeliveryJob, deleteEmptyDeliveryRun, moveDeliveryJobs, setDeliveryLoaded } from "./actions";
import { orderDetailHref } from "@/lib/delivery/order-links";
import { StopDetails } from "./stop-card";
import { VerifyAddressButton } from "./verify-address-button";
import { RunEditor } from "./run-editor";
import { DeliveryDateChoices } from "./delivery-date-choices";
import { RunMap } from "./run-map";
import { InlineRunField } from "./inline-run-field";
import { RunDrivingEstimate } from "./run-driving-estimate";
import { compareRunStops } from "@/lib/delivery/run-summary";
import styles from "./delivery-desk.module.css";

type Props = { date: string; today: string; days: string[]; view: "week" | "day"; initialRunId: string | null; routes: RoutePlan[]; jobs: DeliveryStop[]; attentionIds: string[]; truncated: boolean; canTrackJobs?: boolean; canImportPrintavo?: boolean; ordersInbox?: ReactNode; ordersCount?: number };

function PlanningChevron({ forward = false, double = false }: { forward?: boolean; double?: boolean }) {
  return <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><g transform={forward ? "rotate(180 10 10)" : undefined}><path d={double ? "M9 5 4 10 9 15 M16 5 11 10 16 15" : "M12 5 7 10 12 15"} /></g></svg>;
}

export function DeliveryPlanner({ date, today, days, view, initialRunId, routes, jobs, attentionIds, truncated, canTrackJobs = false, canImportPrintavo = false, ordersInbox, ordersCount = 0 }: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [inboxTab,setInboxTab] = useState(canImportPrintavo?"orders":"tasks");
  const [selected, setSelected] = useState<string[]>([]);
  const [pending, startTransition] = useTransition();
  const [notice, setNotice] = useState<PlannerActionState>({ message: "" });
  const [moving, setMoving] = useState<string[]>([]);
  const [moveDate, setMoveDate] = useState(defaultScheduleDate(today));
  const [target, setTarget] = useState("");
  const [editingRun, setEditingRun] = useState<RoutePlan | null>(null);
  const [editDate, setEditDate] = useState(defaultScheduleDate(today));
  const [editorSession, setEditorSession] = useState(0);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [detailSession, setDetailSession] = useState(0);
  const [mapTarget, setMapTarget] = useState<{ run: string | null; stop: string | null }>({ run: null, stop: null });
  const moveDialog = useRef<HTMLDialogElement>(null), runDialog = useRef<HTMLDialogElement>(null), detailDialog = useRef<HTMLDialogElement>(null), mapDialog = useRef<HTMLDialogElement>(null);
  const findRun = (id: string | null) => routes.find(run => run.id === id) || null;
  const detail = jobs.find(job => job.id === detailId);
  const focusedMap = jobs.find(job => job.id === mapTarget.stop);
  const mapRun = findRun(mapTarget.run);
  const unscheduled = jobs.filter(job => !job.route_id && !job.delivery_proofs);
  const inbox = unscheduled.filter(job => job.source_kind !== "printavo" && !attentionIds.includes(job.id));
  const attention = unscheduled.filter(job => attentionIds.includes(job.id));
  const actualSelection = selected.filter(id => jobs.some(job => job.id === id && !job.delivery_proofs));
  const currentRuns = routes.filter(run => view === "day" ? run.delivery_date === date : days.includes(run.delivery_date));
  const visibleDays = view === "day" ? [date] : days;
  const availableTargets = routes.filter(run => run.delivery_date === moveDate);
  const url = (day: string, mode = view, run?: string, start = days[0]) => {
    const params=new URLSearchParams({date:day,start,view:mode,...(run?{run}:{})});
    for(const key of ["ordersQ","ordersDue","ordersPage","includeUnpaid"]) {const value=searchParams.get(key);if(value)params.set(key,value);}
    return `/delivery-planning?${params}`;
  };
  const pageUrl = (offset: number) => url(date, view, initialRunId || undefined, shiftDate(days[0], offset));

  function createRun(day = defaultScheduleDate(today)) {
    setEditingRun(null); setEditDate(day < today ? today : day); setEditorSession(value => value + 1);
    runDialog.current?.showModal();
  }
  function openMove(ids: string[]) {
    const existingRun=ids.length===1?findRun(jobs.find(job=>job.id===ids[0])?.route_id??null):null;
    const day=defaultScheduleDate(today,existingRun?.delivery_date);
    setMoving(ids); setMoveDate(day); setTarget(existingRun?.delivery_date===day?existingRun.id:preferredRunId(routes,day)); setNotice({ message: "" }); moveDialog.current?.showModal();
  }
  function move() {
    const records: JobMove[] = moving.flatMap(id => { const job = jobs.find(job => job.id === id); return job ? [{ id, route_id: target || null, updated_at: job.updated_at }] : []; });
    startTransition(async () => {
      const result = await moveDeliveryJobs(records); setNotice(result);
      if (!result.error) { setSelected([]); setMoving([]); moveDialog.current?.close(); }
    });
  }
  function showDetails(job: DeliveryStop) { setDetailId(job.id); setDetailSession(value => value + 1); detailDialog.current?.showModal(); }
  function showMap(runId: string | null, stopId: string | null = null) { setMapTarget({ run: runId, stop: stopId }); mapDialog.current?.showModal(); }
  function jobRow(job: DeliveryStop): ReactNode {
    const completed = !!job.delivery_proofs;
    const verified = hasVerifiedDestination(job);
    return <article key={job.id} id={`delivery-job-${job.id}`} className={styles.plannerJob} aria-label={job.overview}>
      <input type="checkbox" className={styles.jobSelect} aria-label={`Select ${job.overview}`} checked={actualSelection.includes(job.id)} disabled={pending || completed} onChange={event => setSelected(current => event.target.checked ? [...current, job.id] : current.filter(id => id !== job.id))} />
      <div className={styles.plannerJobBody}>
        <div className={styles.plannerJobHeading}><h4>{job.printavo_order_id && canImportPrintavo ? <Link className={styles.orderTitleLink} href={orderDetailHref(job.printavo_order_id, date, job.route_id)}>{job.overview}</Link> : job.overview}</h4>{job.visual_id ? <span>#{job.visual_id}</span> : null}{completed ? <span className={styles.doneBadge}>Completed</span> : null}</div>
        <p className={styles.plannerAddress}>{job.address || "Checklist task · no destination"}</p>
        <div className={styles.plannerJobMeta}>{verified ? <span className={styles.zoneBadge} data-zone={job.zone}>Zone {job.zone}</span> : job.address ? <span className={styles.warningText}>Unverified</span> : null}<span>{job.stop_type === "sales" ? "Sales visit" : job.stop_type}</span>{job.carton_count !== null ? <span>{job.carton_count} cartons</span> : null}{job.time_window ? <span>{job.time_window}</span> : null}{job.salesperson_name ? <span>{job.salesperson_name}</span> : null}</div>
        {job.other_details ? <p className={styles.plannerNote}>{job.other_details}</p> : null}
        {attentionIds.includes(job.id) ? <p className={styles.warningText}>{job.address_error || "Resolve the address or customer pickup/delivery preference before dispatch."}</p> : null}
        <div className={styles.plannerJobActions}>
          {!completed ? <button type="button" className={styles.textAction} disabled={pending} onClick={() => openMove([job.id])}>{job.route_id ? "Move job" : "Choose day & run"}</button> : null}
          <button type="button" className={styles.quietAction} onClick={() => showDetails(job)}>Show details</button>
          {canTrackJobs ? <Link className={styles.quietAction} href={`/job-tracking/${job.id}`}>Activity</Link> : null}
          {!completed && job.source_kind !== "printavo" ? <button type="button" className={styles.deleteButton} disabled={pending} onClick={() => { if (window.confirm(`Delete ${job.overview} from delivery planning?`)) startTransition(async () => setNotice(await archiveDeliveryJob(job.id, job.updated_at))); }}>Delete</button> : null}
          {job.address && !completed ? <button type="button" className={styles.quietAction} onClick={() => showMap(job.route_id, job.id)}>View map</button> : null}
          {job.address && !verified && !completed ? <VerifyAddressButton stopId={job.id} address={job.address} /> : null}
          {job.route_id && !completed ? <label className={styles.inlineLoaded}><input type="checkbox" checked={job.loaded} disabled={pending} onChange={event => { const loaded = event.target.checked; startTransition(async () => setNotice(await setDeliveryLoaded(job.id, job.updated_at, loaded))); }} />Loaded</label> : null}
        </div>
      </div>
    </article>;
  }
  function runCard(run: RoutePlan) {
    const assigned = jobs.filter(job => job.route_id === run.id).sort(compareRunStops);
    const unfinished = assigned.filter(job => !job.delivery_proofs);
    const loaded = unfinished.filter(job => job.loaded).length;
    const completed = assigned.length - unfinished.length;
    const status = assigned.length && completed === assigned.length ? "Completed" : !assigned.length ? "Empty run" : loaded === unfinished.length ? "Loading checked" : "Planning";
    return <details key={run.id} data-run-id={run.id} className={styles.runCard} open={initialRunId === run.id}>
      <summary className={styles.runCardSummary}><div className={styles.runSummaryBody}><h3><InlineRunField runId={run.id} updatedAt={run.updated_at} field="run_name" value={run.run_name} /></h3><p>{displayDeparture(run.departure_time)} · {assigned.length} {assigned.length === 1 ? "job" : "jobs"} · {status}</p><p className={styles.runDrivingLine}><RunDrivingEstimate key={assigned.map(job => `${job.id}:${job.updated_at}`).join("|")} runId={run.id} /></p><div className={styles.runDriverLine}><InlineRunField runId={run.id} updatedAt={run.updated_at} field="driver_name" value={run.driver_name} /></div></div><span aria-hidden="true" className={styles.runChevron}>⌄</span></summary>
      <div className={styles.runCardMeta}><span>{loaded}/{unfinished.length} loaded{completed ? ` · ${completed} completed` : ""}</span>{run.delivery_date < today && unfinished.length ? <span className={styles.warningText}>Overdue · move unfinished jobs</span> : null}{assigned.some(job => job.address) ? <span>Driving estimate includes return to Mythic; time at stops is additional.</span> : null}</div>
      <div className={styles.runCardTools}><button type="button" className={styles.textAction} onClick={() => { setEditingRun(run); setEditDate(run.delivery_date); setEditorSession(value => value + 1); runDialog.current?.showModal(); }}>Edit run / change day</button><button type="button" className={styles.quietAction} onClick={() => showMap(run.id)}>Map</button></div>
      {assigned.length ? assigned.map(jobRow) : <p className={styles.emptyPlanner}>Assign jobs from the unscheduled inbox.</p>}
      <div className={styles.runCardFooter}><Link href={`/delivery-planning/driver?${new URLSearchParams({ date: run.delivery_date, run: run.id })}`} className={styles.button}>Driver checklist ↗</Link>{!assigned.length ? <button type="button" className={styles.deleteButton} disabled={pending} onClick={() => { if (window.confirm(`Delete the empty ${run.run_name}?`)) startTransition(async () => setNotice(await deleteEmptyDeliveryRun(run.id, run.updated_at))); }}>Delete empty run</button> : null}</div>
    </details>;
  }
  return <>
    <header className={styles.planningHeading}><div><p className={styles.eyebrow}>Dispatch control · {view === "week" ? "5-day overview" : "Daily dispatch"}</p><h1 className={styles.title}>Plan the day, one run at a time</h1><p className={styles.subtitle}>One driver, separate departures. Schedule jobs into a run, then check loading before handoff.</p></div><div className={styles.headingActions}>{canImportPrintavo ? <button type="button" className={styles.button} aria-controls="unscheduled-inbox" onClick={() => { setInboxTab("orders"); document.getElementById("unscheduled-inbox")?.scrollIntoView({ behavior:"smooth",block:"start" }); }}>+ Printavo order</button> : null}<button type="button" className={styles.button} aria-controls="delivery-task-intake" onClick={() => { const intake = document.getElementById("delivery-task-intake") as HTMLDetailsElement | null; if (intake) { intake.open = true; intake.scrollIntoView({ behavior: "smooth", block: "start" }); } }}>+ Add task</button><button type="button" className={styles.primary} onClick={() => { setMoving([]); createRun(); }}>+ New run</button></div></header>
    <div className={styles.planningToolbar}>
      <nav className={styles.viewSwitch} aria-label="Planning layout"><Link href={url(date, "week", initialRunId || undefined)} aria-current={view === "week" ? "page" : undefined}>5-day overview</Link><Link href={url(date, "day", initialRunId || undefined)} aria-current={view === "day" ? "page" : undefined}>Daily dispatch</Link></nav>
      <div className={styles.planningSelection}><p id="planning-selection" aria-live="polite" aria-atomic="true">Selected: <time dateTime={date}>{displayDay(date)}, {date.slice(0, 4)}</time><span> · Tulsa time</span>{!days.includes(date) ? <span> · Outside visible dates</span> : null}</p>{!days.includes(date) ? <Link className={styles.textAction} href={url(date, view, initialRunId || undefined, revealPlanningDate(date, days[0]))} scroll={false}>Show selected day</Link> : null}</div>
      <div className={styles.headingActions}><Link className={styles.button} href={url(today, view, undefined, shiftDate(today, -1))} scroll={false}>Today</Link><button type="button" className={styles.button} onClick={() => router.refresh()} disabled={pending}>↻ Refresh</button></div>
    </div>
    <nav className={styles.dayNavigation} aria-label="Planning days" aria-describedby="planning-selection">
      <div className={styles.dayControls}>
        <Link className={styles.dayChevron} href={pageUrl(-5)} scroll={false} aria-label="Previous 5 days" title="Move visible dates back five days"><PlanningChevron double /></Link>
        <Link className={styles.dayChevron} href={pageUrl(-1)} scroll={false} aria-label="Previous day" title="Move visible dates back one day"><PlanningChevron /></Link>
      </div>
      <div className={styles.dayStrip}>{days.map(day => { const count = routes.filter(run => run.delivery_date === day).length; return <Link key={day} href={url(day)} scroll={false} aria-current={day === date ? "date" : undefined}><strong>{displayDay(day)}</strong><span>{day === today ? <span className={styles.dayToday}>Today</span> : null}{count} {count === 1 ? "run" : "runs"}</span></Link>; })}</div>
      <div className={styles.dayControls}>
        <Link className={styles.dayChevron} href={pageUrl(1)} scroll={false} aria-label="Next day" title="Move visible dates forward one day"><PlanningChevron forward /></Link>
        <Link className={styles.dayChevron} href={pageUrl(5)} scroll={false} aria-label="Next 5 days" title="Move visible dates forward five days"><PlanningChevron forward double /></Link>
      </div>
    </nav>
    {notice.message ? <div className={`${styles.plannerNotice} ${notice.error ? styles.error : ""}`} role={notice.error ? "alert" : "status"}><p>{notice.message}</p>{notice.undo?.length ? <button className={styles.button} disabled={pending} onClick={() => startTransition(async () => setNotice(await moveDeliveryJobs(notice.undo!)))}>Undo move</button> : null}</div> : null}
    {truncated ? <p role="alert" className={styles.warningText}>This view reached its workload limit. Some jobs or runs may be missing.</p> : null}
    {actualSelection.length ? <div className={styles.selectionBar}><strong>{actualSelection.length} selected</strong><button className={styles.primary} disabled={pending || actualSelection.length > 100} onClick={() => openMove(actualSelection)}>Move selected</button><button className={styles.button} onClick={() => setSelected([])}>Clear selection</button></div> : null}
    <div className={view === "day" ? styles.dayPlanner : styles.weekPlanner}>
      <section id="unscheduled-inbox" className={styles.inboxPanel} aria-label="Unscheduled inbox"><header className={styles.plannerPanelHeading}><h2>Unscheduled inbox</h2></header>
        <nav className={styles.inboxTabs} aria-label="Inbox type">{canImportPrintavo?<button type="button" aria-pressed={inboxTab==="orders"} onClick={()=>setInboxTab("orders")}>Orders <span>{ordersCount}</span></button>:null}<button type="button" aria-pressed={inboxTab==="tasks"} onClick={()=>setInboxTab("tasks")}>Tasks <span>{inbox.length}</span></button></nav>
        {inboxTab==="orders"?ordersInbox:<div className={styles.inboxJobs}>{inbox.length?inbox.map(jobRow):<p className={styles.emptyPlanner}>No standalone tasks are waiting. Add an errand, pickup or sales visit below. Order deliveries are listed under Orders.</p>}</div>}
        <details className={styles.attentionPanel}><summary>Existing jobs needing attention <strong>{attention.length}</strong></summary>{attention.length?attention.map(jobRow):<p className={styles.emptyPlanner}>No existing jobs need address or customer-preference review.</p>}</details>
      </section>
      <div className={styles.scheduledDays}>{visibleDays.map(day => <section key={day} className={styles.plannerDay} data-selected={day === date || undefined} aria-label={`Runs for ${day}`}><header className={styles.plannerDayHeading}><h2>{displayDay(day)}{day === today ? <span>Today</span> : null}</h2><button className={styles.quietAction} onClick={() => { setMoving([]); createRun(day); }}>+ Add run</button></header>{currentRuns.filter(run => run.delivery_date === day).map(runCard)}{!currentRuns.some(run => run.delivery_date === day) ? <div className={styles.emptyRunDay}><p>No runs for this date.</p><button className={styles.textAction} onClick={() => { setMoving([]); createRun(day); }}>Create a run</button></div> : null}</section>)}</div>
    </div>
    <dialog ref={moveDialog} className={styles.plannerDialog} aria-labelledby="move-jobs-title" onCancel={() => setMoving([])}><header className={styles.plannerDialogHeader}><div><p className={styles.eyebrow}>Schedule jobs</p><h2 id="move-jobs-title">Move {moving.length} {moving.length === 1 ? "job" : "jobs"}</h2></div><button className={styles.dialogClose} aria-label="Close move jobs" onClick={() => { moveDialog.current?.close(); setMoving([]); }} disabled={pending}>×</button></header>
      <form className={styles.runEditor} onSubmit={event => { event.preventDefault(); move(); }}>
        <DeliveryDateChoices today={today} value={moveDate} onChange={day=>{setMoveDate(day);setTarget(preferredRunId(routes,day));}} disabled={pending} />
        <label>Run<select className={styles.field} value={target} onChange={event => setTarget(event.target.value)}><option value="">Unscheduled inbox · no run</option>{availableTargets.map(run => <option key={run.id} value={run.id}>{run.run_name} · {displayDeparture(run.departure_time)}</option>)}</select></label>
        {!availableTargets.length ? <p className={styles.plannerHelp}>{isDate(moveDate) ? <>No runs on this day. <button type="button" className={styles.textAction} onClick={() => { moveDialog.current?.close(); createRun(moveDate); }}>Create a run for {displayDay(moveDate)}</button></> : "Choose a day to find or create a delivery run."}</p> : null}
        <p className={styles.plannerHelp}>Moving between runs clears loading checks. Completed deliveries stay in history. Choosing the inbox removes these jobs from their current run.</p>
        {notice.error ? <p role="alert" className={styles.formError}>{notice.message}</p> : null}
        <div className={styles.dialogActions}><button type="button" className={styles.button} disabled={pending} onClick={() => { moveDialog.current?.close(); setMoving([]); }}>Cancel</button><button className={styles.primary} disabled={pending}>{pending ? "Moving…" : target ? "Move jobs" : "Return to inbox"}</button></div>
      </form>
    </dialog>
    <dialog ref={runDialog} className={styles.plannerDialog} aria-labelledby="edit-run-title"><header className={styles.plannerDialogHeader}><div><p className={styles.eyebrow}>Delivery run</p><h2 id="edit-run-title">{editingRun ? "Edit run / change day" : "Create a delivery run"}</h2></div><button className={styles.dialogClose} aria-label="Close run editor" onClick={() => runDialog.current?.close()}>×</button></header>
      <RunEditor key={editorSession} run={editingRun} date={editDate} today={today} onCancel={() => runDialog.current?.close()} onSaved={state => { runDialog.current?.close(); setNotice(state); if (moving.length) { setMoveDate(state.date!); setTarget(state.routeId!); moveDialog.current?.showModal(); } else router.push(url(state.date!, view, state.routeId, revealPlanningDate(state.date!, days[0]))); }} />
    </dialog>
    <dialog ref={detailDialog} className={styles.detailsDialog} aria-labelledby="planner-detail-title"><header className={styles.detailsDialogHeader}><div><p className={styles.eyebrow}>Job details</p><h3 id="planner-detail-title">{detail?.overview || "Job details"}</h3><p className={styles.detailsDialogAddress}>{detail?.address || "Checklist task · no destination"}</p></div><button className={styles.detailsDialogClose} aria-label="Close job details" onClick={() => detailDialog.current?.close()}>×</button></header><div key={`${detailId}-${detailSession}`} className={styles.detailsDialogBody}>{detail ? detail.delivery_proofs ? <p>This job is completed. Its delivery record is available in <Link href="/delivery-planning/history">Completions</Link>.</p> : <StopDetails stop={detail} date={detail.delivery_routes?.delivery_date || date} modal /> : null}</div></dialog>
    <dialog ref={mapDialog} className={`${styles.plannerDialog} ${styles.mapDialog}`} aria-labelledby="run-map-title"><header className={styles.plannerDialogHeader}><h2 id="run-map-title">{focusedMap?.overview || mapRun?.run_name || "Run map"}</h2><button className={styles.dialogClose} aria-label="Close run map" onClick={() => mapDialog.current?.close()}>×</button></header>{mapRun || focusedMap ? <RunMap run={mapRun} focused={focusedMap} jobs={jobs.filter(job => job.route_id === mapRun?.id)} /> : null}</dialog>
  </>;
}
