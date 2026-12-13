import { getDeliveryBoard } from "@/lib/delivery/data";
import { businessDate, isDate } from "@/lib/delivery/policy";
import { createClient } from "@/utils/supabase/server";
import { SetupNotice } from "./components";
import { TaskComposer } from "./task-composer";
import { DeliveryPlanner } from "./planner";
import styles from "./delivery-desk.module.css";
import { getCurrentProfile } from "@/lib/auth/current-profile";
import { canAccessFeature, canImportPrintavoDelivery } from "@/lib/features/feature-flags";
import { getSavedPrintavoOrders } from "@/lib/delivery/printavo-orders";
import { PrintavoOrderIntake } from "./printavo-order-intake";

export default async function DeliveryBoard({ searchParams }: { searchParams: Promise<{ date?: string; start?: string; run?: string; view?: string; message?: string }> }) {
  const params = await searchParams;
  const { profile } = await getCurrentProfile();
  const today = businessDate();
  const date = typeof params.date === "string" && isDate(params.date) ? params.date : today;
  const view = params.view === "day" ? "day" : "week";
  const windowStart = typeof params.start === "string" && isDate(params.start) ? params.start : undefined;
  const supabase = await createClient();
  const canImport = canImportPrintavoDelivery(profile);
  const [board, savedOrders] = await Promise.all([
    getDeliveryBoard(supabase, date, typeof params.run === "string" ? params.run : undefined, windowStart),
    canImport ? getSavedPrintavoOrders(supabase) : Promise.resolve(null),
  ]);
  if (!board.ok) return <SetupNotice />;
  return <div className={styles.page}>
    <DeliveryPlanner date={date} today={today} days={board.days} view={view} initialRunId={board.route?.id || null}
      routes={board.routes} jobs={board.allStops} attentionIds={board.attentionIds} truncated={board.truncated} canTrackJobs={canAccessFeature(profile, "jobTracking")} canImportPrintavo={canImport} />
    {savedOrders ? <details id="printavo-order-intake" className={styles.taskIntake}><summary>+ Add a delivery from a saved Printavo order</summary><PrintavoOrderIntake orders={savedOrders.orders} available={savedOrders.ok} truncated={savedOrders.truncated} canTrackJobs={canAccessFeature(profile, "jobTracking")} /></details> : null}
    <details id="delivery-task-intake" className={styles.taskIntake}><summary>+ Add delivery task, errand, or pickup</summary><TaskComposer date={date} locations={board.locations} /></details>
  </div>;
}
