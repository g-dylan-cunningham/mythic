import { z } from "zod";
import type { Profile } from "@/lib/auth/roles";
import type { DeliveryStop } from "@/lib/delivery/data";
import { canAccessFeature } from "@/lib/features/feature-flags";
import { hasVerifiedDestination, isDate } from "@/lib/delivery/policy";
import { getDeliveryMaps } from "@/lib/delivery/google-maps-server";
import { deliveryMapsMessage } from "@/lib/delivery/google-maps";
import { createClient } from "@/utils/supabase/server";

const headers = { "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" };
const failure = (message: string, status: number) => Response.json({ message }, { status, headers });

export async function GET(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return failure("Sign in to view delivery maps.", 401);
  const { data: profile } = await supabase.from("profiles")
    .select("id,email,full_name,role,department,authority_level,is_active").eq("id", user.id).single<Profile>();
  if (!canAccessFeature(profile, "deliveryDesk")) return failure("Delivery planning is unavailable for this account.", 403);
  const params = new URL(request.url).searchParams;
  const date = params.get("date") || "";
  const stopId = params.get("stop");
  let runId = params.get("run");
  if (!isDate(date) || (stopId !== null && !z.uuid().safeParse(stopId).success) || (runId !== null && !z.uuid().safeParse(runId).success)) return failure("Choose a valid run or stop.", 400);
  if (!stopId && !runId) {
    const runs = await supabase.from("delivery_routes").select("id").eq("delivery_date", date).limit(2);
    if (runs.error) return failure("Delivery runs could not be loaded.", 503);
    if (runs.data.length > 1) return failure("Choose a specific delivery run to preview its destinations.", 400);
    runId = runs.data[0]?.id || null;
  }
  // Accept identifiers only. This is not a public address lookup or arbitrary URL proxy.
  let query = supabase.from("delivery_stops")
    .select(`id,place_id,zone,address_error,round_trip_miles,round_trip_minutes,delivery_proofs(id)${stopId ? "" : ",delivery_routes!inner(delivery_date)"}`)
    .is("archived_at", null);
  if (stopId) query = query.eq("id", stopId);
  else {
    query = query.eq("delivery_routes.delivery_date", date).order("route_position", { nullsFirst: false }).order("created_at");
    if (runId) query = query.eq("route_id", runId);
    else query = query.is("route_id", null);
  }
  const stops = await query.limit(500).returns<Pick<DeliveryStop, "id" | "place_id" | "zone" | "address_error" | "round_trip_miles" | "round_trip_minutes" | "delivery_proofs">[]>();
  if (stops.error) return failure("Delivery destinations could not be loaded. Refresh and try again.", 503);
  if (stopId && !stops.data?.length) return failure("This stop is no longer available. Refresh the board.", 404);
  const mapped = (stops.data || []).filter((stop) => stop.delivery_proofs === null && hasVerifiedDestination(stop))
    .map((stop) => ({ place_id: stop.place_id!, zone: stop.zone }));
  try {
    const image = await getDeliveryMaps().staticMap(mapped);
    return new Response(new Uint8Array(image).buffer, { headers: { ...headers, "Content-Type": "image/png" } });
  } catch (error) { return failure(deliveryMapsMessage(error), 503); }
}
