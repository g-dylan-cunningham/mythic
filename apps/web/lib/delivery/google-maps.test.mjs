import assert from "node:assert/strict";
import test from "node:test";
import { createDeliveryMapsClient, DeliveryMapsError, deliveryMapsMessage } from "./google-maps.ts";
import { hasVerifiedDestination, HEADQUARTERS } from "./policy.ts";

const key = "unit-test-private-key";
const address = "2727 S Rockford Rd, Tulsa, OK 74114";
const destination = () => ({ place_id: "place-philbrook", types: ["street_address"], address_components: [
  { short_name: "2727", types: ["street_number"] }, { short_name: "S Rockford Rd", types: ["route"] },
  { short_name: "US", types: ["country"] }, { short_name: "74114", types: ["postal_code"] },
] });
const geocoded = (result = destination()) => Response.json({ status: "OK", results: [result] });
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jkX8AAAAASUVORK5CYII=", "base64");

test("verification uses the geocoded place ID and traffic-aware driving before classifying", async () => {
  const calls = [];
  const client = createDeliveryMapsClient(key, async (input, options) => {
    const url = new URL(input);
    calls.push(url.pathname);
    assert.equal(options.cache, "no-store");
    assert.equal(options.redirect, "error");
    if (url.pathname.endsWith("/geocode/json")) {
      assert.equal(url.searchParams.get("address"), address);
      assert.equal(url.searchParams.get("components"), "country:US");
      return geocoded();
    }
    assert.equal(options.headers["X-Goog-Api-Key"], key);
    assert.equal(url.search, "");
    const route = JSON.parse(options.body);
    assert.deepEqual(route.origin, { address: HEADQUARTERS });
    assert.deepEqual(route.destination, { placeId: "place-philbrook" });
    assert.equal(route.routingPreference, "TRAFFIC_AWARE");
    return Response.json({ routes: [{ distanceMeters: 7200, duration: "720s" }] });
  });
  const result = await client.verify(address);
  assert.deepEqual(result, { place_id: "place-philbrook", zone: "B", round_trip_miles: 8.9, round_trip_minutes: 24, fee_label: "$45", address_error: null });
  assert.equal(hasVerifiedDestination(result), true);
  assert.deepEqual(calls, ["/maps/api/geocode/json", "/directions/v2:computeRoutes"]);
});

for (const [name, change] of [
  ["partial matches", (result) => { result.partial_match = true; }],
  ["ZIP corrections", (result) => { result.address_components.at(-1).short_name = "74103"; }],
  ["non-US results", (result) => { result.address_components[2].short_name = "CA"; }],
  ["a street without a building number", (result) => { result.address_components.shift(); }],
]) {
  test(`verification rejects ${name} without calling Routes`, async () => {
    let count = 0;
    const result = destination(); change(result);
    const client = createDeliveryMapsClient(key, async () => { count++; return geocoded(result); });
    await assert.rejects(client.verify(address), DeliveryMapsError);
    assert.equal(count, 1);
  });
}

test("no-result and ambiguous addresses require correction", async () => {
  for (const body of [{ status: "ZERO_RESULTS", results: [] }, { status: "OK", results: [destination(), destination()] }]) {
    const client = createDeliveryMapsClient(key, async () => Response.json(body));
    await assert.rejects(client.verify(address), DeliveryMapsError);
  }
});

test("missing configuration and incomplete addresses fail before any provider request", async () => {
  assert.throws(() => createDeliveryMapsClient(""), /GOOGLE_MAPS_API_KEY/);
  const client = createDeliveryMapsClient(key, async () => { assert.fail("No request should be made"); });
  await assert.rejects(client.verify("2727 S Rockford"), /full US street address/);
});

test("provider and network errors never expose the key, secret URLs, or raw bodies", async () => {
  const secretUrl = `https://maps.googleapis.com/maps/api/geocode/json?key=${key}`;
  for (const fetcher of [
    async () => Response.json({ error: { status: "PERMISSION_DENIED", message: secretUrl } }, { status: 403 }),
    async () => { throw new Error(`Failed ${secretUrl}`); },
  ]) {
    const client = createDeliveryMapsClient(key, fetcher);
    await assert.rejects(client.verify(address), (error) => {
      assert.ok(error instanceof DeliveryMapsError);
      assert.ok(!error.message.includes(key));
      assert.ok(!error.message.includes("https://"));
      assert.equal(error.cause, undefined);
      return true;
    });
  }
  assert.ok(!deliveryMapsMessage(new Error(secretUrl)).includes(key));
});

test("a failed or malformed driving lookup cannot produce verified fields", async () => {
  for (const body of [{ routes: [] }, { routes: [{}] }, { routes: [{ distanceMeters: -1, duration: "10s" }] }, { routes: [{ distanceMeters: 1000, duration: "unknown" }] }]) {
    let count = 0;
    const client = createDeliveryMapsClient(key, async () => ++count === 1 ? geocoded() : Response.json(body));
    await assert.rejects(client.verify(address), /driving route/);
  }
});

test("a zero-distance route accepts Google's omitted default distance field", async () => {
  let count = 0;
  const client = createDeliveryMapsClient(key, async () => ++count === 1 ? geocoded() : Response.json({ routes: [{ duration: "0s" }] }));
  const result = await client.verify(address);
  assert.equal(result.round_trip_miles, 0);
  assert.equal(result.round_trip_minutes, 1);
  assert.equal(result.zone, "A");
  assert.equal(hasVerifiedDestination(result), true);
});

test("map markers use saved place IDs and cap the preview at HQ plus 14 destinations", async () => {
  const client = createDeliveryMapsClient(key, async (input) => {
    const url = new URL(input);
    assert.equal(url.origin, "https://maps.googleapis.com");
    const markers = url.searchParams.getAll("markers");
    assert.equal(markers.length, 15);
    assert.ok(markers[0].includes(HEADQUARTERS));
    assert.ok(markers[1].endsWith("place_id:place-0"));
    assert.ok(markers[14].endsWith("place_id:place-13"));
    assert.equal(url.searchParams.has("path"), false, "Pins must not pretend to be a solved road route");
    return new Response(png, { headers: { "Content-Type": "image/png" } });
  });
  assert.deepEqual(Buffer.from(await client.staticMap(Array.from({ length: 20 }, (_, i) => ({ place_id: `place-${i}`, zone: "A" })))), png);
});

test("map warnings and invalid images are reported instead of claiming a complete preview", async () => {
  for (const response of [
    new Response(png, { headers: { "Content-Type": "image/png", "x-staticmap-api-warning": "geocoding issue" } }),
    new Response("unavailable", { headers: { "Content-Type": "text/plain" } }),
  ]) {
    const client = createDeliveryMapsClient(key, async () => response);
    await assert.rejects(client.staticMap([]), /could not render/);
  }
});

test("a place ID or zone alone does not establish complete delivery verification", () => {
  assert.equal(hasVerifiedDestination({ place_id: "place", zone: "A" }), false);
  assert.equal(hasVerifiedDestination({ place_id: "place", zone: "A", round_trip_miles: 2, round_trip_minutes: 8, address_error: "Lookup failed" }), false);
});

test("run estimate follows all stops and returns to HQ without doubling the total or optimizing", async () => {
  const client = createDeliveryMapsClient(key, async (url, options) => {
    assert.equal(new URL(url).pathname, "/directions/v2:computeRoutes");
    const body = JSON.parse(options.body);
    assert.deepEqual(body.origin, { address: HEADQUARTERS });
    assert.deepEqual(body.destination, { address: HEADQUARTERS });
    assert.deepEqual(body.intermediates, [{ placeId: "first-stop" }, { placeId: "second-stop" }]);
    assert.equal(body.routingPreference, "TRAFFIC_UNAWARE");
    assert.equal(body.optimizeWaypointOrder, false);
    assert.equal(options.headers["X-Goog-Api-Key"], key);
    return Response.json({ routes: [{ distanceMeters: 16093.44, duration: "1501s" }] });
  });
  assert.deepEqual(await client.estimateRun(["first-stop", "second-stop"]), { minutes: 26, miles: 10 });
});
test("invalid run destinations never reach Google and provider errors never reveal credentials", async () => {
  let calls = 0;
  const client = createDeliveryMapsClient(key, async () => { calls++; throw Error(`vendor-url?key=${key}`); });
  await assert.rejects(client.estimateRun([]), DeliveryMapsError);
  await assert.rejects(client.estimateRun(Array(26).fill("place")), DeliveryMapsError);
  await assert.rejects(client.estimateRun(["bad|place"]), DeliveryMapsError);
  assert.equal(calls, 0);
  await assert.rejects(client.estimateRun(["place"]), error => error instanceof DeliveryMapsError && !error.message.includes(key));
});
