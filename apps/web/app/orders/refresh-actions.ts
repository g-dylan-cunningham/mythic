"use server";

import { revalidatePath } from "next/cache";
import { getCurrentProfile } from "@/lib/auth/current-profile";
import { canAccessFeature } from "@/lib/features/feature-flags";
import { savedOrderId } from "@/lib/delivery/order-links";
import { runSinglePrintavoFetch } from "@/lib/printavo/fetch-ingestion";
import { createClient } from "@/utils/supabase/server";
import { logPrintavoFetch } from "@/lib/printavo/fetch-diagnostics";

export type OrderRefreshState = { message: string; error?: boolean; checkedAt?: string };
export async function refreshOrderFromPrintavo(_previous: OrderRefreshState, form: FormData): Promise<OrderRefreshState> {
  const { profile } = await getCurrentProfile();
  if (!canAccessFeature(profile, "printavoFetching")) return { error: true, message: "Printavo refresh access is required." };
  const id = savedOrderId(String(form.get("order_id") ?? ""));
  if (!id) return { error: true, message: "A saved order is required." };
  let ingestionStarted = false;
  try {
    const client = await createClient("order_details");
    ingestionStarted = true;
    const result = await runSinglePrintavoFetch(client, id);
    if (result.skipped) return { message: result.skipped === "running" ? "Another Printavo fetch is running. Try again shortly."
      : result.skipped === "vendor_cooldown" ? "Printavo requested a cooldown. Try again later."
      : "This order was checked recently. Wait one minute before refreshing again." };
    revalidatePath(`/orders/${id}`);
    revalidatePath("/dashboard");
    revalidatePath("/reporting/printavo-sync");
    return { checkedAt: new Date().toISOString(), message: result.updated ? "Updated this order from Printavo. Delivery scheduling was preserved." : "Checked Printavo. This saved order is already current." };
  } catch (error) {
    if (!ingestionStarted) logPrintavoFetch("failed", { origin: "order", stage: "worker_setup" }, error);
    return { error: true, message: "Printavo could not be checked. Saved order and delivery details were preserved. Try again later." };
  }
}
