import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { activityEventSchema } from "./events.ts";

export const trackingJobSchema = z.object({
  id: z.uuid(), overview: z.string(), customer_name: z.string().nullable(), visual_id: z.string().nullable(), printavo_order_id: z.number().nullable(),
  address: z.string().nullable(), zone: z.string().nullable(), address_error: z.string().nullable(), status: z.string(), route_id: z.string().nullable(),
  run_name: z.string().nullable(), delivery_date: z.string().nullable(), departure_time: z.string().nullable(), driver_name: z.string().nullable(),
  proof_id: z.string().nullable(), delivered_at: z.string().nullable(), updated_at: z.string(),
  recipient_name: z.string().nullable().optional(), completion_notes: z.string().nullable().optional(), delivery_person_name: z.string().nullable().optional(),
  has_proof_media: z.boolean().optional(), carton_count: z.number().nullable().optional(), time_window: z.string().nullable().optional(),
  contact_name: z.string().nullable().optional(), contact_phone: z.string().nullable().optional(), driver_instructions: z.string().nullable().optional(),
});
export type TrackingJob = z.infer<typeof trackingJobSchema>;
export async function getTrackingJobs(client: SupabaseClient, query: string, state: string, page: number) {
  const result = await client.rpc("tracking_delivery_jobs", { p_query: query, p_state: state, p_page: page });
  const parsed = z.object({ jobs: z.array(trackingJobSchema), count: z.number() }).safeParse(result.data);
  return result.error || !parsed.success ? null : parsed.data;
}
export async function getTrackingJob(client: SupabaseClient, id: string, page: number) {
  const result = await client.rpc("tracking_delivery_job", { p_id: id, p_page: page });
  if (result.error) return { error: true as const, data: null };
  if (result.data === null) return { error: false as const, data: null };
  const parsed = z.object({ job: trackingJobSchema, events: z.array(activityEventSchema), count: z.number() }).safeParse(result.data);
  return parsed.success ? { error: false as const, data: parsed.data } : { error: true as const, data: null };
}
export async function getAuditReview(client: SupabaseClient, filters: { q: string; actor: string; domain: string; source: string; from: string | null; to: string | null; page: number }) {
  const result = await client.rpc("review_audit_activity", { p_query: filters.q, p_actor: filters.actor || null, p_domain: filters.domain, p_source: filters.source, p_from: filters.from, p_to: filters.to, p_page: filters.page });
  const parsed = z.object({ events: z.array(activityEventSchema), count: z.number() }).safeParse(result.data);
  return result.error || !parsed.success ? null : parsed.data;
}
