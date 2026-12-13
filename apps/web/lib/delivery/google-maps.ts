import { z } from "zod";
import { deliveryAddressError } from "./address.ts";
import { HEADQUARTERS, roundTripEstimate, STATIC_MAP_STOP_LIMIT } from "./policy.ts";

// Credentials are supplied only by google-maps-server.ts. This module is also
// testable with an injected fetch; provider bodies/URLs never become UI errors.
export class DeliveryMapsError extends Error {}

const placeIdSchema = z.string().min(1).max(1000).regex(/^[A-Za-z0-9_-]+$/);
const geocodeSchema = z.object({
  place_id: placeIdSchema,
  partial_match: z.boolean().optional(),
  types: z.array(z.string()),
  address_components: z.array(z.object({ short_name: z.string(), types: z.array(z.string()) })),
});
// Routes omits numeric fields whose protobuf default is zero, even when masked.
// A destination at HQ therefore has duration "0s" and no distanceMeters field.
const routeSchema = z.object({ distanceMeters: z.number().finite().nonnegative().default(0), duration: z.string().regex(/^\d+(?:\.\d+)?s$/) });
const pngSignature = [137, 80, 78, 71, 13, 10, 26, 10];
const colors: Record<string, string> = { A: "0x358a63", B: "0x3685a4", C: "0xd37b36", Outside: "0x747d85" };
export type MapDestination = { place_id: string; zone: string | null };

function providerFailure(service: string, status?: string | number): never {
  if (["REQUEST_DENIED", "PERMISSION_DENIED", "UNAUTHENTICATED", 401, 403].includes(status || "")) {
    throw new DeliveryMapsError(`Google ${service} access was denied. Check that this API is enabled, billing is active, and key restrictions allow this server.`);
  }
  if (["OVER_QUERY_LIMIT", "OVER_DAILY_LIMIT", "RESOURCE_EXHAUSTED", 429].includes(status || "")) {
    throw new DeliveryMapsError(`Google ${service} is unavailable because of a billing or usage limit. Ask an administrator to check Google Cloud and retry.`);
  }
  throw new DeliveryMapsError(`Google ${service} could not complete the request. Try again shortly.`);
}

export function deliveryMapsMessage(error: unknown) {
  return error instanceof DeliveryMapsError ? error.message : "The mapping service could not complete this request. Try again.";
}

export function createDeliveryMapsClient(apiKey: string, fetcher: typeof fetch = fetch) {
  if (!apiKey.trim()) throw new DeliveryMapsError("Google Maps needs GOOGLE_MAPS_API_KEY configured in this environment.");

  async function request(service: string, url: URL | string, options: RequestInit = {}) {
    try {
      return await fetcher(url, { ...options, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(12000) });
    } catch {
      // Do not rethrow fetch errors: their stack/cause may include a secret URL.
      throw new DeliveryMapsError(`Google ${service} could not be reached. Check the connection and try again.`);
    }
  }

  async function json(service: string, url: URL | string, options: RequestInit = {}) {
    const response = await request(service, url, options);
    let body;
    try { body = await response.json(); } catch { providerFailure(service, response.status); }
    if (!response.ok) providerFailure(service, response.status);
    return body;
  }

  async function geocode(address: string) {
    const addressError = deliveryAddressError(address, true);
    if (addressError) throw new DeliveryMapsError(addressError);
    const url = new URL("https://maps.googleapis.com/maps/api/geocode/json");
    url.search = new URLSearchParams({ address, region: "us", components: "country:US", language: "en", key: apiKey }).toString();
    const body = await json("Geocoding", url);
    if (body.status === "ZERO_RESULTS") throw new DeliveryMapsError("Google could not find this address. Check the street, city, state, and ZIP, then try again.");
    if (body.status !== "OK") providerFailure("Geocoding", body.status);
    const parsed = geocodeSchema.safeParse(body.results?.[0]);
    if (!parsed.success || body.results.length !== 1) throw new DeliveryMapsError("Google could not identify one complete destination. Check the address before trying again.");
    const result = parsed.data;
    const component = (type: string) => result.address_components.find((part) => part.types.includes(type))?.short_name;
    if (result.partial_match || component("country") !== "US" || !component("street_number") || !component("route") || !component("postal_code") ||
      !result.types.some((type) => ["street_address", "premise", "subpremise"].includes(type))) {
      throw new DeliveryMapsError("Google found only a partial or approximate address. Check the street number, city, state, and ZIP before retrying.");
    }
    const enteredZip = address.replace(/(?:,\s*|\s+)(?:US|USA|UNITED STATES(?: OF AMERICA)?)$/i, "").trim().match(/\b(\d{5})(?:-\d{4})?$/)?.[1];
    if (enteredZip !== component("postal_code")) throw new DeliveryMapsError("Google found a destination with a different ZIP. Check the address and ZIP before retrying.");
    return { place_id: result.place_id };
  }

  async function verify(address: string) {
    const location = await geocode(address);
    const body = await json("Routes", "https://routes.googleapis.com/directions/v2:computeRoutes", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Goog-Api-Key": apiKey, "X-Goog-FieldMask": "routes.distanceMeters,routes.duration" },
      body: JSON.stringify({ origin: { address: HEADQUARTERS }, destination: { placeId: location.place_id },
        travelMode: "DRIVE", routingPreference: "TRAFFIC_AWARE", computeAlternativeRoutes: false, languageCode: "en-US", units: "IMPERIAL" }),
    });
    const route = routeSchema.safeParse(body.routes?.[0]);
    if (!route.success) throw new DeliveryMapsError("Google could not find a driving route to this address. Check the destination and try again.");
    const estimate = roundTripEstimate(route.data.distanceMeters, Number(route.data.duration.slice(0, -1)));
    return { ...location, zone: estimate.zone, round_trip_miles: estimate.miles, round_trip_minutes: estimate.minutes,
      fee_label: estimate.fee, address_error: null };
  }

  async function staticMap(destinations: MapDestination[]) {
    const url = new URL("https://maps.googleapis.com/maps/api/staticmap");
    url.search = new URLSearchParams({ size: "640x420", scale: "2", format: "png32", maptype: "roadmap", key: apiKey }).toString();
    url.searchParams.append("markers", `color:0x282f34|label:M|${HEADQUARTERS}`);
    for (const [index, destination] of destinations.slice(0, STATIC_MAP_STOP_LIMIT).entries()) {
      if (!placeIdSchema.safeParse(destination.place_id).success) throw new DeliveryMapsError("A saved map location is invalid. Verify its address again.");
      const label = "123456789ABCDE"[index];
      url.searchParams.append("markers", `color:${colors[destination.zone || ""] || colors.Outside}|label:${label}|place_id:${destination.place_id}`);
    }
    if (!destinations.length) { url.searchParams.set("center", HEADQUARTERS); url.searchParams.set("zoom", "12"); }
    url.searchParams.append("style", "feature:poi|element:labels|visibility:off");
    url.searchParams.append("style", "feature:transit|visibility:off");
    const response = await request("Maps Static", url);
    if (!response.ok) providerFailure("Maps Static", response.status);
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (!response.headers.get("content-type")?.startsWith("image/png") || bytes.length > 5 * 1024 * 1024 ||
      bytes.length < 24 || !pngSignature.every((value, index) => bytes[index] === value) || response.headers.has("x-staticmap-api-warning")) {
      throw new DeliveryMapsError("Google could not render all map locations. Verify the destinations and retry the preview.");
    }
    return bytes;
  }

  async function estimateRun(placeIds: string[]) {
    if (!placeIds.length || placeIds.length > 25 || placeIds.some(id => !placeIdSchema.safeParse(id).success)) {
      throw new DeliveryMapsError("Choose between 1 and 25 verified destinations for a driving estimate.");
    }
    const body = await json("Routes", "https://routes.googleapis.com/directions/v2:computeRoutes", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Goog-Api-Key": apiKey, "X-Goog-FieldMask": "routes.distanceMeters,routes.duration" },
      body: JSON.stringify({ origin: { address: HEADQUARTERS }, destination: { address: HEADQUARTERS },
        intermediates: placeIds.map(placeId => ({ placeId })), travelMode: "DRIVE", routingPreference: "TRAFFIC_UNAWARE",
        optimizeWaypointOrder: false, computeAlternativeRoutes: false, languageCode: "en-US", units: "IMPERIAL" }),
    });
    const route = routeSchema.safeParse(body.routes?.[0]);
    if (!route.success) throw new DeliveryMapsError("Google could not estimate this run. Verify the destinations and try again.");
    // This is already the entire HQ → stops → HQ route. Do not double it as we
    // do for the individual destination estimates used for zone classification.
    return { minutes: Math.max(1, Math.ceil(Number(route.data.duration.slice(0, -1)) / 60)), miles: Math.round(route.data.distanceMeters / 1609.344 * 10) / 10 };
  }

  return { geocode, verify, staticMap, estimateRun };
}
