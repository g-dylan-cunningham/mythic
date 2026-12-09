import "server-only";
import { createDeliveryMapsClient } from "./google-maps";

export function getDeliveryMaps() {
  return createDeliveryMapsClient(process.env.GOOGLE_MAPS_API_KEY || "");
}
