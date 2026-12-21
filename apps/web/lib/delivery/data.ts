import type { SupabaseClient } from "@supabase/supabase-js";
import { businessDate, hasVerifiedDestination } from "./policy.ts";
import { deliveryAddressError } from "./address.ts";
import { historySearchFilter, shiftDate, tulsaMidnight, planningDays } from "./planning.ts";
import { compareRunStops } from "./run-summary.ts";

export type DeliveryStop = {
  id: string;
  source_kind: "printavo" | "manual" | "task";
  printavo_order_id: number | null;
  overview: string;
  visual_id: string | null;
  address: string | null;
  place_id: string | null;
  zone: string | null;
  address_error: string | null;
  round_trip_miles: number | null;
  round_trip_minutes: number | null;
  fee_label: string | null;
  updated_at: string;
  created_at: string;
  loaded: boolean;
  carton_count: number | null;
  stop_type: string;
  contact_name: string | null;
  contact_phone: string | null;
  time_window: string | null;
  driver_instructions: string | null;
  other_details: string | null;
  salesperson_name: string | null;
  route_id: string | null;
  route_position: number | null;
  delivery_routes: Pick<RoutePlan, "id" | "delivery_date" | "run_name" | "departure_time"> | null;
  // The unique stop_id makes this a one-to-one embed, not an array.
  delivery_proofs: { id: string } | null;
};

export type DeliveryLocation = { id: string; name: string; address: string };
export type RoutePlan = {
  id: string; delivery_date: string; run_name: string; run_qualifier?: string; departure_time: string; updated_at: string;
  driver_name: string | null; salesperson_name: string | null; vehicle_notes: string | null;
};
export type ScheduleChange = { id: string; created_at: string; label: string; actor: string; previous_run: string; next_run: string };
export const STOP_FIELDS = "id,source_kind,printavo_order_id,overview,visual_id,address,place_id,zone,address_error,round_trip_miles,round_trip_minutes,fee_label,created_at,updated_at,loaded,carton_count,stop_type,contact_name,contact_phone,time_window,driver_instructions,other_details,salesperson_name,route_id,route_position,delivery_routes(id,delivery_date,run_name,departure_time),delivery_proofs(id)";
export const RUN_FIELDS = "id,delivery_date,run_name,run_qualifier,departure_time,updated_at,driver_name,salesperson_name,vehicle_notes";

export async function getDeliveryBoard(supabase: SupabaseClient, date: string, routeId?: string, windowStart?: string) {
  const days = planningDays(date, windowStart);
  const firstDate = [date, days[0], businessDate()].sort()[0];
  const [stops, locations, routes, requests] = await Promise.all([
    supabase.from("delivery_stops")
      .select(STOP_FIELDS).is("delivery_proofs", null)
      .is("archived_at", null).order("created_at").limit(1001).returns<DeliveryStop[]>(),
    supabase.from("delivery_locations").select("id,name,address").order("name").limit(500).returns<DeliveryLocation[]>(),
    supabase.from("delivery_routes").select(RUN_FIELDS).gte("delivery_date", firstDate)
      .order("delivery_date").order("departure_time").order("id").limit(501).returns<RoutePlan[]>(),
    supabase.from("delivery_requests").select("order_id,status,selection").limit(1000),
  ]);
  if (stops.error || locations.error || routes.error || requests.error) {
    return { ok: false as const };
  }
  const visibleRuns = (routes.data ?? []).filter(run => days.includes(run.delivery_date));
  const manifestRuns = (routes.data ?? []).filter(run => days.includes(run.delivery_date) || run.delivery_date === date);
  const route = (routes.data ?? []).find(run => run.delivery_date === date && (!routeId || run.id === routeId)) ?? null;
  // Keep the selected day's completed jobs even when its tile is offscreen, so
  // Daily dispatch doesn't lose its manifest while someone browses other dates.
  const manifests = manifestRuns.length ? await supabase.from("delivery_stops").select(STOP_FIELDS)
    .in("route_id", manifestRuns.map(run => run.id)).is("archived_at", null).order("created_at").limit(1001).returns<DeliveryStop[]>() : { data: [], error: null };
  if (manifests.error) return { ok: false as const };
  const allStops = [...new Map([...(stops.data ?? []), ...(manifests.data ?? [])].map(stop => [stop.id, stop])).values()];
  const preferences = new Map((requests.data ?? []).map((request) => [Number(request.order_id), request]));
  const unfinished = allStops.filter((stop) => stop.delivery_proofs === null);
  const attention = (stop: DeliveryStop) => {
    if (deliveryAddressError(stop.address || "", stop.source_kind === "printavo" || stop.stop_type === "delivery") ||
      (stop.address && !hasVerifiedDestination(stop))) return true;
    if (stop.source_kind !== "printavo") return false;
    const preference = preferences.get(stop.printavo_order_id ?? 0);
    return !stop.address || !!stop.address_error || preference?.status === "pending" || preference?.selection === "pickup";
  };
  const selected = unfinished.filter((stop) => route && stop.route_id === route.id);
  const available = unfinished.filter((stop) => !stop.route_id);
  return {
    ok: true as const,
    selected: selected.sort(compareRunStops),
    ready: available.filter((stop) => !attention(stop)),
    attention: available.filter(attention),
    locations: locations.data ?? [],
    route, routes: routes.data ?? [], visibleRuns, days, allStops,
    selectedAll: allStops.filter(stop => route && stop.route_id === route.id).sort(compareRunStops),
    attentionIds: unfinished.filter(attention).map(stop => stop.id),
    truncated: (stops.data?.length ?? 0) > 1000 || (manifests.data?.length ?? 0) > 1000 || (routes.data?.length ?? 0) > 500,
  };
}

export async function getDeliveryHistory(supabase: SupabaseClient, filters: { q?: string; from?: string; to?: string; page?: number } = {}) {
  let query = supabase.from("delivery_proofs")
    .select("id,customer_name,address,visual_id,delivery_method,delivery_person_name,recipient_name,notes,delivered_at,photo_key,signature_key,delivery_stops(route_id,delivery_routes(run_name,delivery_date))", { count: "exact" });
  if (filters.q?.trim()) query = query.or(historySearchFilter(filters.q));
  if (filters.from) query = query.gte("delivered_at", tulsaMidnight(filters.from));
  if (filters.to) query = query.lt("delivered_at", tulsaMidnight(shiftDate(filters.to, 1)));
  const start = ((filters.page ?? 1) - 1) * 25;
  return query.order("delivered_at", { ascending: false }).order("id").range(start, start + 24);
}
