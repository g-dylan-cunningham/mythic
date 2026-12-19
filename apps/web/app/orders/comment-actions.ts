"use server";

import { z } from "zod";
import { getCurrentProfile } from "@/lib/auth/current-profile";
import { canViewOrderDetails } from "@/lib/features/feature-flags";
import { savedOrderId } from "@/lib/delivery/order-links";
import { commentBodySchema } from "@/lib/orders/data";
import { createClient } from "@/utils/supabase/server";

export type CommentActionState = { message: string; error?: boolean; saved?: boolean };
export async function saveOrderComment(_previous: CommentActionState, form: FormData): Promise<CommentActionState> {
  const { profile, user } = await getCurrentProfile();
  if (!canViewOrderDetails(profile)) return { error: true, message: "Internal order access is required to comment." };
  const orderId = savedOrderId(String(form.get("order_id") ?? ""));
  const parsed = z.object({ id: z.uuid(), body: commentBodySchema }).safeParse({ id: form.get("comment_id"), body: form.get("body") });
  if (!orderId || !parsed.success) return { error: true, message: parsed.success ? "Choose a saved order." : parsed.error.issues[0].message };
  const { id, body } = parsed.data;
  const client = await createClient("order_details");
  const expected = form.get("expected");
  if (expected) {
    if (!z.iso.datetime({ offset: true }).safeParse(expected).success) return { error: true, message: "Reload the comment before editing it." };
    const updated = await client.from("order_comments").update({ body }).eq("id", id).eq("printavo_order_id", orderId)
      .eq("author_user_id", user.id).eq("updated_at", expected).select("id").maybeSingle();
    if (updated.error) return { error: true, message: "The comment could not be saved. Your edit is still here." };
    return updated.data ? { saved: true, message: "Comment updated." } : { error: true, message: "This comment changed or is unavailable. Reload comments before saving again." };
  }
  const created = await client.from("order_comments").insert({ id, printavo_order_id: orderId, body }).select("id").single();
  if (created.error?.code === "23505") {
    // A retry with the same draft identity must not post the comment twice.
    const existing = await client.from("order_comments").select("id").eq("id", id).eq("printavo_order_id", orderId).eq("author_user_id", user.id).eq("body", body).maybeSingle();
    if (existing.data) return { saved: true, message: "Comment posted." };
  }
  return created.error ? { error: true, message: "The comment could not be posted. Your draft is still here; try again." } : { saved: true, message: "Comment posted." };
}
