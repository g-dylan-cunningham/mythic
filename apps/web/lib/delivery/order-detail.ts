import type { SupabaseClient } from "@supabase/supabase-js";
import { STOP_FIELDS, RUN_FIELDS, type DeliveryStop, type RoutePlan } from "./data.ts";
import { businessDate } from "./policy.ts";

export type OrderDeliveryStop = DeliveryStop & {
  archived_at: string | null;
  delivery_routes: (NonNullable<DeliveryStop["delivery_routes"]> & { driver_name: string | null }) | null;
  delivery_proofs: { id: string; delivered_at: string } | null;
};
export async function getOrderDelivery(client: SupabaseClient, orderId: number) {
  const [stop, runs, preference] = await Promise.all([
    client.from("delivery_stops").select(`${STOP_FIELDS.replace("departure_time)", "departure_time,driver_name)").replace("delivery_proofs(id)", "delivery_proofs(id,delivered_at)")},archived_at`).eq("printavo_order_id", orderId).maybeSingle<OrderDeliveryStop>(),
    client.from("delivery_routes").select(RUN_FIELDS).gte("delivery_date", businessDate()).order("delivery_date").order("departure_time").limit(501).returns<RoutePlan[]>(),
    client.from("delivery_requests").select("status,selection").eq("order_id", orderId).maybeSingle(),
  ]);
  return {
    ok: !stop.error && !runs.error && !preference.error, stop: stop.data, runs: (runs.data ?? []).slice(0, 500),
    truncated: (runs.data?.length ?? 0) > 500,
    preferenceBlocked: preference.data?.status === "pending" || preference.data?.selection === "pickup",
    preference: preference.data?.selection ?? null,
  };
}
