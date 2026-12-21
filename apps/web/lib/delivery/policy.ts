export const DELIVERY_TIMEZONE = "America/Chicago";
export const HEADQUARTERS = "2015 E 3rd Street, Tulsa, OK 74104";

export type DeliveryZone = "A" | "B" | "C" | "Outside";
export const STATIC_MAP_STOP_LIMIT = 14; // HQ plus 14 place IDs fits Google's 15-location limit.

export function hasVerifiedDestination(stop: { place_id?: string | null; zone?: string | null; round_trip_miles?: number | null; round_trip_minutes?: number | null; address_error?: string | null }) {
  return !!stop.place_id && ["A", "B", "C", "Outside"].includes(stop.zone || "") &&
    typeof stop.round_trip_miles === "number" && Number.isFinite(stop.round_trip_miles) && stop.round_trip_miles >= 0 &&
    typeof stop.round_trip_minutes === "number" && Number.isFinite(stop.round_trip_minutes) && stop.round_trip_minutes >= 1 && !stop.address_error;
}

export function businessDate(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: DELIVERY_TIMEZONE,
    year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now);
  const value = (type: string) => parts.find((part) => part.type === type)?.value;
  return `${value("year")}-${value("month")}-${value("day")}`;
}

export function isDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function nextRouteDate(today: string, weekday: number) {
  if (!isDate(today) || !Number.isInteger(weekday) || weekday < 0 || weekday > 6) throw new Error("Choose a valid date and weekday.");
  const date = new Date(`${today}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + (weekday - date.getUTCDay() + 7) % 7);
  return date.toISOString().slice(0, 10);
}

export function canArchiveStop(stop: { source_kind: string; delivery_proofs: { id: string } | null }) {
  return (stop.source_kind === "manual" || stop.source_kind === "task") && stop.delivery_proofs === null;
}

export function classifyRoundTrip(miles: number, minutes: number): DeliveryZone {
  if (!Number.isFinite(miles) || !Number.isFinite(minutes) || miles < 0 || minutes < 1) {
    throw new Error("A valid driving distance and duration are required.");
  }
  if (miles <= 8 && minutes <= 20) return "A";
  if (miles <= 18 && minutes <= 35) return "B";
  if (miles <= 30 && minutes <= 55) return "C";
  return "Outside";
}

export const zoneFees: Record<DeliveryZone, string> = {
  A: "$25", B: "$45", C: "$75–95", Outside: "Courier quote",
};

export function roundTripEstimate(oneWayMeters: number, oneWaySeconds: number) {
  if (!Number.isFinite(oneWayMeters) || !Number.isFinite(oneWaySeconds) || oneWayMeters < 0 || oneWaySeconds < 0) {
    throw new Error("A valid driving distance and duration are required.");
  }
  const miles = Math.round((oneWayMeters * 2 / 1609.344) * 10) / 10;
  const minutes = Math.max(1, Math.round(oneWaySeconds * 2 / 60));
  const zone = classifyRoundTrip(miles, minutes);
  return { miles, minutes, zone, fee: zoneFees[zone] };
}

export function directionsUrl(addresses: string[]) {
  const mapped = addresses.map((address) => address.trim()).filter(Boolean);
  if (!mapped.length) return null;
  const url = new URL("https://www.google.com/maps/dir/");
  url.searchParams.set("api", "1");
  url.searchParams.set("origin", HEADQUARTERS);
  url.searchParams.set("destination", HEADQUARTERS);
  url.searchParams.set("travelmode", "driving");
  url.searchParams.set("waypoints", mapped.join("|"));
  return url.toString();
}
