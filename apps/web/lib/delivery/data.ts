import type { SupabaseClient } from "@supabase/supabase-js";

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
  delivery_routes: { delivery_date: string } | null;
  // The unique stop_id makes this a one-to-one embed, not an array.
  delivery_proofs: { id: string } | null;
};

export type DeliveryLocation = { id: string; name: string; address: string };
export type RoutePlan = { id: string; driver_name: string | null; salesperson_name: string | null; vehicle_notes: string | null };

export async function getDeliveryBoard(supabase: SupabaseClient, date: string) {
  const [stops, locations, route, requests] = await Promise.all([
    supabase.from("delivery_stops")
      .select("id,source_kind,printavo_order_id,overview,visual_id,address,place_id,zone,address_error,round_trip_miles,round_trip_minutes,fee_label,updated_at,loaded,carton_count,stop_type,contact_name,contact_phone,time_window,driver_instructions,other_details,salesperson_name,route_id,route_position,delivery_routes(delivery_date),delivery_proofs(id)")
      .is("archived_at", null).order("created_at").limit(501).returns<DeliveryStop[]>(),
    supabase.from("delivery_locations").select("id,name,address").order("name").limit(500).returns<DeliveryLocation[]>(),
    supabase.from("delivery_routes").select("id,driver_name,salesperson_name,vehicle_notes").eq("delivery_date", date).maybeSingle<RoutePlan>(),
    supabase.from("delivery_requests").select("order_id,status,selection").limit(1000),
  ]);
  if (stops.error || locations.error || route.error || requests.error) {
    return { ok: false as const };
  }
  const preferences = new Map((requests.data ?? []).map((request) => [Number(request.order_id), request]));
  const unfinished = (stops.data ?? []).filter((stop) => stop.delivery_proofs === null);
  const attention = (stop: DeliveryStop) => {
    if (stop.source_kind !== "printavo") return false;
    const preference = preferences.get(stop.printavo_order_id ?? 0);
    return !stop.address || !!stop.address_error || preference?.status === "pending" || preference?.selection === "pickup";
  };
  const selected = unfinished.filter((stop) => stop.delivery_routes?.delivery_date === date);
  const available = unfinished.filter((stop) => stop.delivery_routes?.delivery_date !== date);
  return {
    ok: true as const,
    selected: selected.sort((a, b) => (a.route_position ?? Number.MAX_SAFE_INTEGER) - (b.route_position ?? Number.MAX_SAFE_INTEGER)),
    ready: available.filter((stop) => !attention(stop)),
    attention: available.filter(attention),
    locations: locations.data ?? [],
    route: route.data,
    truncated: (stops.data?.length ?? 0) > 500,
  };
}

export async function getDeliveryHistory(supabase: SupabaseClient) {
  return supabase.from("delivery_proofs")
    .select("id,customer_name,address,visual_id,delivery_method,delivery_person_name,recipient_name,notes,delivered_at,photo_key,signature_key")
    .order("delivered_at", { ascending: false }).limit(100);
}
