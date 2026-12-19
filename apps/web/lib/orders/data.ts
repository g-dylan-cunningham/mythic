import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { activityEventSchema } from "../activity/events.ts";

export const commentBodySchema = z.string().trim().min(1, "Write a comment before posting.").max(4000, "Keep comments to 4,000 characters or fewer.");
export const orderCommentSchema = z.object({
  id: z.guid(), printavo_order_id: z.number(), author_user_id: z.guid().nullable(), author_name: z.string(), body: z.string(),
  created_at: z.string(), updated_at: z.string(), edited_at: z.string().nullable(),
});
export type OrderComment = z.infer<typeof orderCommentSchema>;
export const orderCommentsPageSchema = z.object({ comments: z.array(orderCommentSchema), hasMore: z.boolean(), page: z.number() });
export type OrderCommentsPage = z.infer<typeof orderCommentsPageSchema>;
export const orderActivityPageSchema = z.object({ events: z.array(activityEventSchema), hasMore: z.boolean(), page: z.number() });
export type OrderActivityPage = z.infer<typeof orderActivityPageSchema>;

export async function getOrderCommentsPage(client: SupabaseClient, orderId: number, page = 1) {
  const result = await client.rpc("order_comments_page", { p_order_id: orderId, p_page: page });
  const parsed = orderCommentsPageSchema.safeParse(result.data);
  return result.error || !parsed.success ? null : parsed.data;
}

export async function getOrderActivityPage(client: SupabaseClient, orderId: number, page: number, includeDelivery: boolean) {
  const result = await client.rpc("order_activity_page", { p_order_id: orderId, p_page: page, p_include_delivery: includeDelivery });
  const parsed = orderActivityPageSchema.safeParse(result.data);
  return result.error || !parsed.success ? null : parsed.data;
}
