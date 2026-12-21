import { getDeliveryBoard } from "@/lib/delivery/data";
import { businessDate, isDate } from "@/lib/delivery/policy";
import { createClient } from "@/utils/supabase/server";
import { SetupNotice } from "./components";
import { TaskComposer } from "./task-composer";
import { DeliveryPlanner } from "./planner";
import styles from "./delivery-desk.module.css";
import { getCurrentProfile } from "@/lib/auth/current-profile";
import { canAccessFeature, canImportPrintavoDelivery } from "@/lib/features/feature-flags";
import { getWorkspacePage } from "@/lib/printavo/workspace";
import { readOrderDeskState } from "@/lib/printavo/order-desk-state";
import { PrintavoOrderIntake } from "./printavo-order-intake";

export default async function DeliveryBoard({ searchParams }: { searchParams: Promise<{ date?: string; start?: string; run?: string; view?: string; message?: string; ordersQ?: string; ordersPage?: string; ordersDue?: string; includeUnpaid?: string }> }) {
  const params = await searchParams;
  const { profile } = await getCurrentProfile();
  const today = businessDate();
  const date = typeof params.date === "string" && isDate(params.date) ? params.date : today;
  const view = params.view === "day" ? "day" : "week";
  const windowStart = typeof params.start === "string" && isDate(params.start) ? params.start : undefined;
  const supabase = await createClient();
  const canImport = canImportPrintavoDelivery(profile);
  const includeUnpaid = params.includeUnpaid === "true";
  const candidateState = readOrderDeskState(new URLSearchParams({ q:typeof params.ordersQ === "string"?params.ordersQ:"", page:typeof params.ordersPage === "string"?params.ordersPage:"1", due:typeof params.ordersDue === "string"?params.ordersDue:"all", delivery:"unscheduled", payment:includeUnpaid?"all":"paid" }));
  const [board, savedOrders] = await Promise.all([
    getDeliveryBoard(supabase, date, typeof params.run === "string" ? params.run : undefined, windowStart),
    canImport ? getWorkspacePage(supabase,candidateState,true) : Promise.resolve(null),
  ]);
  if (!board.ok) return <SetupNotice />;
  return <div className={styles.page}>
    <DeliveryPlanner date={date} today={today} days={board.days} view={view} initialRunId={board.route?.id || null}
      routes={board.routes} jobs={board.allStops} attentionIds={board.attentionIds} truncated={board.truncated} canTrackJobs={canAccessFeature(profile, "jobTracking")} canImportPrintavo={canImport}
      ordersCount={savedOrders?.total_matching ?? 0} ordersInbox={savedOrders?<PrintavoOrderIntake page={savedOrders} context={{date,view,start:windowStart,run:board.route?.id}} query={candidateState.query} due={candidateState.due??"all"} includeUnpaid={includeUnpaid}/>:null} />

    <details id="delivery-task-intake" className={styles.taskIntake}><summary>+ Add errand, pickup, or sales visit</summary><TaskComposer date={date} locations={board.locations} /></details>
  </div>;
}
