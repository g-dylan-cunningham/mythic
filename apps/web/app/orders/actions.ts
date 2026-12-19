"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentProfile } from "@/lib/auth/current-profile";
import { canImportPrintavoDelivery } from "@/lib/features/feature-flags";
import { getSavedPrintavoOrders, printavoDeliveryOverview } from "@/lib/delivery/printavo-orders";
import { businessDate } from "@/lib/delivery/policy";
import { savedOrderId } from "@/lib/delivery/order-links";
import { createClient } from "@/utils/supabase/server";
import { createPrintavoDeliveryJob, moveDeliveryJobs } from "@/app/delivery-planning/actions";

export type OrderScheduleState = { message: string; error?: boolean; saved?: boolean };

export async function saveOrderSchedule(_previous: OrderScheduleState, form: FormData): Promise<OrderScheduleState> {
  const { profile } = await getCurrentProfile();
  if (!canImportPrintavoDelivery(profile)) return { error: true, message: "Delivery scheduling is unavailable for this account." };
  const orderId = savedOrderId(String(form.get("order_id") ?? ""));
  const runId = z.uuid().safeParse(form.get("route_id"));
  if (!orderId || !runId.success) return { error: true, message: "Choose a delivery day and run." };
  const client = await createClient("delivery_desk");
  const [saved, run] = await Promise.all([
    getSavedPrintavoOrders(client, orderId),
    client.from("delivery_routes").select("id,delivery_date").eq("id", runId.data).maybeSingle(),
  ]);
  const order = saved.orders[0];
  if (!saved.ok || !order) return { error: true, message: "The saved order is unavailable. Reload before scheduling." };
  if (run.error || !run.data || run.data.delivery_date < businessDate() || run.data.delivery_date !== form.get("date")) return { error: true, message: "The selected run changed or is unavailable. Reload and choose a current run." };

  let result: OrderScheduleState;
  if (order.job_id) {
    // Use the version the employee reviewed, never a newly read version that
    // could silently overwrite another employee's scheduling change.
    const expected = String(form.get("expected") ?? "");
    if (form.get("stop_id") !== order.job_id || !expected) return { error: true, message: "This order already has a delivery job. Reload to review its existing schedule." };
    const moved = await moveDeliveryJobs([{ id: order.job_id, route_id: runId.data, updated_at: expected }]);
    result = moved.error ? moved : { saved: true, message: "Delivery schedule saved. Recheck loading before departure." };
  } else {
    if (form.get("stop_id")) return { error: true, message: "The delivery changed. Reload before scheduling." };
    const draft = new FormData();
    draft.set("order_id", String(orderId));
    draft.set("overview", printavoDeliveryOverview(order));
    draft.set("address", String(form.get("address") ?? ""));
    draft.set("salesperson", order.salesperson_name ?? "");
    draft.set("details", "");
    draft.set("type", "delivery");
    draft.set("route_id", runId.data);
    const created = await createPrintavoDeliveryJob({ message: "" }, draft);
    result = created.error ? created : created.created ? { saved: true, message: "Delivery scheduled. Open Delivery Desk to coordinate loading and handoff." } : { error: true, message: "This order was already added by another action. Reload to review its existing delivery." };
  }
  revalidatePath(`/orders/${orderId}`);
  revalidatePath("/dashboard");
  revalidatePath("/job-tracking", "layout");
  return result;
}
