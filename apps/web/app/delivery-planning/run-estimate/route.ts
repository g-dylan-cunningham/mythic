import { z } from "zod";
import type { Profile } from "@/lib/auth/roles";
import { canAccessFeature } from "@/lib/features/feature-flags";
import { createClient } from "@/utils/supabase/server";
import { HEADQUARTERS } from "@/lib/delivery/policy";
import { runDestinations, type EstimateStop } from "@/lib/delivery/run-summary";
import { estimateRunDriving } from "@/lib/delivery/run-estimate-server";
import { deliveryMapsMessage } from "@/lib/delivery/google-maps";

const headers = { "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff" };
const failure = (message: string, status: number) => Response.json({ message }, { status, headers });
export async function GET(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return failure("Sign in to view driving estimates.", 401);
  const { data: profile } = await supabase.from("profiles").select("id,email,full_name,role,department,authority_level,is_active").eq("id", user.id).single<Profile>();
  if (!canAccessFeature(profile, "deliveryDesk")) return failure("Delivery planning is unavailable for this account.", 403);
  const run = z.uuid().safeParse(new URL(request.url).searchParams.get("run"));
  if (!run.success) return failure("Choose a valid run.", 400);
  const existing = await supabase.from("delivery_routes").select("id").eq("id", run.data).maybeSingle();
  if (existing.error) return failure("This run could not be loaded. Try again.", 503);
  if (!existing.data) return failure("This run is no longer available.", 404);
  // Include completed jobs: the card summarizes the whole planned run. Preserve
  // manifest order; estimating does not optimize, schedule, or mutate any jobs.
  const stops = await supabase.from("delivery_stops")
    .select("source_kind,stop_type,address,place_id,zone,address_error,round_trip_miles,round_trip_minutes")
    .eq("route_id", run.data).is("archived_at", null).order("route_position", { nullsFirst: false }).order("created_at").order("id")
    .limit(501).returns<EstimateStop[]>();
  if (stops.error) return failure("Run destinations could not be loaded. Try again.", 503);
  if (stops.data.length > 500) return Response.json({ kind: "limit" }, { headers });
  const manifest = runDestinations(stops.data);
  if (manifest.kind !== "destinations") return Response.json(manifest, { headers });
  try {
    const estimate = await estimateRunDriving(HEADQUARTERS, manifest.placeIds);
    return Response.json({ kind: "ready", ...estimate, destinations: manifest.placeIds.length }, { headers });
  } catch (error) { return failure(deliveryMapsMessage(error), 503); }
}
