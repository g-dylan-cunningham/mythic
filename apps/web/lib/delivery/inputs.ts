import { z } from "zod";
import type { DeliveryLocation } from "./data";
import { FULL_ADDRESS_MESSAGE, REQUIRED_ADDRESS_MESSAGE, isFullDeliveryAddress } from "./address.ts";

export const deliveryAddressSchema = z.string().trim().max(800, "Use an address of 800 characters or fewer.")
  .refine((value) => value === "" || isFullDeliveryAddress(value), FULL_ADDRESS_MESSAGE);

export const deliveryTaskSchema = z.object({
  overview: z.string().trim().min(1).max(500),
  address: deliveryAddressSchema,
  salesperson: z.string().trim().max(150),
  details: z.string().trim().max(2000),
  type: z.enum(["errand", "pickup", "sales", "delivery"]),
  location: z.union([z.uuid(), z.literal("")]),
}).refine((task) => task.type !== "delivery" || !!task.address, { path: ["address"], message: REQUIRED_ADDRESS_MESSAGE });

export const deliveryLocationSchema = z.object({
  name: z.string().trim().min(1, "Give this favorite a name.").max(150),
  address: deliveryAddressSchema.refine((value) => value.length > 0, "Enter a full address before saving a favorite."),
});

export type LocationActionState = {
  message: string;
  error?: boolean;
  location?: DeliveryLocation;
  removedId?: string;
};

export type TaskActionState = { message: string; error?: boolean; updatedAt?: string };

// A changed address invalidates all metrics and identifiers for its old location.
// Saving address text alone must never manufacture a verified zone or quote.
export function unverifiedAddressFields(address: string, sourceKind: string) {
  return {
    address: address || null,
    place_id: null,
    zone: null,
    round_trip_miles: null,
    round_trip_minutes: null,
    fee_label: null,
    address_error: sourceKind === "printavo" ? "Verify the updated delivery address before scheduling this Printavo order." : null,
  };
}
