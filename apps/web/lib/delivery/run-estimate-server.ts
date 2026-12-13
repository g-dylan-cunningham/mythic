import "server-only";
import { unstable_cache } from "next/cache";
import { HEADQUARTERS } from "./policy";
import { getDeliveryMaps } from "./google-maps-server";

// The app has not enabled Cache Components. Use the supported legacy Data Cache
// to avoid a billable Routes call on every render. Authenticate and read current
// run membership outside this cache; only provider totals are cached here.
export const estimateRunDriving = unstable_cache(
  async (headquarters: string, placeIds: string[]) => {
    if (headquarters !== HEADQUARTERS) throw new Error("Headquarters configuration changed.");
    return getDeliveryMaps().estimateRun(placeIds);
  }, ["delivery-run-driving-v1"], { revalidate: 900 },
);
