import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { deliveryAddressSchema } from "./inputs.ts";
import { REQUIRED_ADDRESS_MESSAGE } from "./address.ts";

export const savedPrintavoOrderSchema = z.object({
  order_id: z.number().int().positive().max(Number.MAX_SAFE_INTEGER), visual_id: z.string(), customer_name: z.string(),
  overview: z.string().nullable(), address: z.string().nullable(), status_name: z.string(), due_date: z.string().nullable(),
  salesperson_name: z.string().nullable(), fetched_at: z.string(), job_id: z.uuid().nullable(), job_status: z.string().nullable(),
});
export type SavedPrintavoOrder = z.infer<typeof savedPrintavoOrderSchema>;
export type PrintavoDeliveryState = { message: string; error?: boolean; jobId?: string; created?: boolean };
export const printavoDeliverySchema = z.object({
  orderId: z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  overview: z.string().trim().min(1).max(500),
  address: deliveryAddressSchema.refine(value => !!value, REQUIRED_ADDRESS_MESSAGE),
  salesperson: z.string().trim().max(150), details: z.string().trim().max(2000),
  type: z.enum(["delivery", "pickup", "errand", "sales"]).default("delivery"),
});
export function isLocalDeliveryStatus(status: string) {
  const words = status.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(" ");
  return words.includes("local") && words.includes("delivery") && words.some(word => word.startsWith("complet")) && !words.some(word => ["quote", "lost", "incomplete"].includes(word));
}
export function printavoDeliveryOverview(order: SavedPrintavoOrder) {
  return `Invoice #${order.visual_id} · ${order.overview || order.customer_name}`.slice(0, 500);
}
export async function getSavedPrintavoOrders(client: SupabaseClient, orderId?: number) {
  const result = await client.rpc("delivery_saved_printavo_orders", { p_order_id: orderId ?? null });
  const parsed = z.array(savedPrintavoOrderSchema).safeParse(result.data);
  if (result.error || !parsed.success) return { ok: false as const, orders: [], truncated: false };
  return { ok: true as const, orders: parsed.data.slice(0, 500), truncated: parsed.data.length > 500 };
}
