"use client";

import Link from "next/link";
import { useActionState, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { RoutePlan } from "@/lib/delivery/data";
import type { OrderDeliveryStop } from "@/lib/delivery/order-detail";
import { displayDay, displayDeparture } from "@/lib/delivery/planning";
import { deliveryPlanHref } from "@/lib/delivery/order-links";
import { DeliveryAddressInput } from "@/app/delivery-planning/delivery-address-input";
import { RunEditor } from "@/app/delivery-planning/run-editor";
import { DeliveryDateChoices } from "@/app/delivery-planning/delivery-date-choices";
import { defaultScheduleDate, preferredRunId } from "@/lib/delivery/standard-schedule";
import { saveOrderSchedule, type OrderScheduleState } from "./actions";
import styles from "./orders.module.css";
import desk from "../delivery-planning/delivery-desk.module.css";

export function OrderScheduler({ orderId, address, stop, runs, today }: { orderId: number; address: string | null; stop: OrderDeliveryStop | null; runs: RoutePlan[]; today: string }) {
  const router = useRouter();
  const initialDate=defaultScheduleDate(today,stop?.delivery_routes?.delivery_date);
  const [date, setDate] = useState(initialDate);
  const [routeId, setRouteId] = useState(stop?.delivery_routes?.delivery_date===initialDate ? stop.route_id??'' : preferredRunId(runs,initialDate));
  const [destination, setDestination] = useState(address ?? "");
  const [editing, setEditing] = useState(!stop?.route_id);
  const [editorSession, setEditorSession] = useState(0);
  const runDialog = useRef<HTMLDialogElement>(null);
  const helpId = useId();
  const [state, action, pending] = useActionState(async (previous: OrderScheduleState, form: FormData) => {
    const result = await saveOrderSchedule(previous, form);
    if (result.saved) { setEditing(false); router.refresh(); }
    return result;
  }, { message: "" });
  const options = runs.filter(run => run.delivery_date === date);
  const nextRun = runs.find(run => run.delivery_date > date);
  const selectedRun = options.some(run => run.id === routeId) ? routeId : "";
  return <>
    {!editing ? <button className={styles.primary} type="button" onClick={() => setEditing(true)}>Change schedule</button> : <form action={action} className={styles.scheduleForm}>
      <input type="hidden" name="order_id" value={orderId} />
      <input type="hidden" name="stop_id" value={stop?.id ?? ""} />
      <input type="hidden" name="expected" value={stop?.updated_at ?? ""} />
      {!stop ? <><label>Confirm delivery address<DeliveryAddressInput value={destination} onChange={setDestination} required helpId={helpId} /></label><p id={helpId} className={styles.muted}>Use a full delivery address, including city, state and ZIP. Changes stay in Mythic.</p></> : <p className={styles.muted}>Using the saved delivery destination above. <Link href={deliveryPlanHref(stop.delivery_routes?.delivery_date ?? today, stop.route_id, stop.id)}>Edit stop details in Delivery Desk →</Link></p>}
      <DeliveryDateChoices name="date" today={today} value={date} onChange={day=>{setDate(day);setRouteId(preferredRunId(runs,day));}} disabled={pending} />
      <div>
        <label>Delivery run<select name="route_id" value={selectedRun} onChange={event => setRouteId(event.target.value)} required disabled={pending}><option value="">Choose a run</option>{options.map(run => <option key={run.id} value={run.id}>{run.run_name} · {displayDeparture(run.departure_time)}{run.driver_name ? ` · ${run.driver_name}` : ""}</option>)}</select></label>
      </div>
      {!options.length ? <div className={styles.emptyRun}><p>No run has been created for this day yet. Create a run below or choose another date.</p>{nextRun?<button type="button" className={styles.button} disabled={pending} onClick={()=>{setDate(nextRun.delivery_date);setRouteId(nextRun.id);}}>Use next existing run · {displayDay(nextRun.delivery_date)} · {displayDeparture(nextRun.departure_time)}</button>:null}</div> : null}
      <div className={styles.actions}><button type="button" className={styles.button} disabled={pending} onClick={() => { setEditorSession(value => value + 1); runDialog.current?.showModal(); }}>+ Create a run</button><button className={styles.primary} disabled={pending || !selectedRun}>{pending ? "Saving delivery…" : stop ? "Save schedule" : "Schedule delivery"}</button>{stop?.route_id ? <button className={styles.button} type="button" disabled={pending} onClick={() => setEditing(false)}>Cancel</button> : null}</div>
      {stop?.loaded ? <p className={styles.muted}>Changing runs clears the loading check so the new departure can be checked again.</p> : null}
    </form>}
    {state.message ? <p className={state.error ? styles.warning : styles.success} role={state.error ? "alert" : "status"}>{state.message}{state.error ? <> <button type="button" className={styles.textButton} onClick={() => router.refresh()}>Reload current delivery</button></> : null}</p> : null}
    <dialog ref={runDialog} className={desk.plannerDialog} aria-labelledby="order-run-title"><header className={desk.plannerDialogHeader}><div><p className={desk.eyebrow}>Delivery Desk</p><h2 id="order-run-title">Create a run · {date ? displayDay(date) : "Choose a date"}</h2></div><button type="button" className={desk.dialogClose} aria-label="Close run editor" onClick={() => runDialog.current?.close()}>×</button></header><RunEditor key={editorSession} run={null} date={date || today} today={today} onCancel={() => runDialog.current?.close()} onSaved={saved => { runDialog.current?.close(); setDate(saved.date!); setRouteId(saved.routeId!); router.refresh(); }} /></dialog>
  </>;
}
