import { z } from "zod";
import { hasVerifiedDestination } from "./policy.ts";

export function compareRunStops(a: { route_position: number | null; created_at?: string; id: string }, b: { route_position: number | null; created_at?: string; id: string }) {
  return (a.route_position ?? Number.MAX_SAFE_INTEGER) - (b.route_position ?? Number.MAX_SAFE_INTEGER)
    || (a.created_at || "").localeCompare(b.created_at || "") || a.id.localeCompare(b.id);
}
export function drivingDuration(minutes: number) {
  const whole = Math.max(1, Math.ceil(minutes));
  return whole < 60 ? `${whole} min` : `${Math.floor(whole / 60)} hr${whole % 60 ? ` ${whole % 60} min` : ""}`;
}
export const runEstimateSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("ready"), minutes: z.number().finite().positive(), miles: z.number().finite().nonnegative(), destinations: z.number().int().positive() }),
  z.object({ kind: z.literal("none") }),
  z.object({ kind: z.literal("unverified"), count: z.number().int().positive() }),
  z.object({ kind: z.literal("limit") }),
]);
export type RunEstimate = z.infer<typeof runEstimateSchema>;
export type EstimateStop = { source_kind: string; stop_type: string; address: string | null; place_id: string | null; zone: string | null; address_error: string | null; round_trip_miles: number | null; round_trip_minutes: number | null };
export function runDestinations(stops: EstimateStop[]) {
  const missing = stops.filter(stop => stop.address ? !hasVerifiedDestination(stop) : stop.stop_type === "delivery" || stop.source_kind === "printavo").length;
  if (missing) return { kind: "unverified" as const, count: missing };
  const placeIds = stops.filter(stop => stop.address && hasVerifiedDestination(stop)).map(stop => stop.place_id!);
  if (!placeIds.length) return { kind: "none" as const };
  if (placeIds.length > 25) return { kind: "limit" as const };
  return { kind: "destinations" as const, placeIds };
}
