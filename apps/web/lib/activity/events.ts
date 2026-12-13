import { z } from "zod";

export const ACTIVITY_DOMAINS = ["delivery", "apparel", "production", "tasks", "accounts", "shipping"] as const;
export const ACTIVITY_SOURCES = ["delivery_desk", "driver_checklist", "customer_profile", "order_details", "admin", "integration"] as const;
export type ActivitySource = typeof ACTIVITY_SOURCES[number];
export const JOB_STATUSES = ["unscheduled", "scheduled", "loaded", "completed", "archived"] as const;
export const activityEventSchema = z.object({
  id: z.uuid(), created_at: z.string(), action: z.string(), source_surface: z.string(), actor_type: z.string(),
  actor_user_id: z.string().nullable().optional(), group_id: z.string().nullable(), domain: z.string().nullable(), related_domains: z.array(z.string()),
  metadata: z.object({ label: z.string().optional(), job_id: z.string().optional(), job_ids: z.array(z.string()).optional(), actor_name: z.string().optional(),
    actor_department: z.string().optional(), previous_run_label: z.string().optional(), next_run_label: z.string().optional(), initiator_name: z.string().optional(), reason: z.string().optional(),
    changes: z.record(z.string(), z.object({ before: z.unknown(), after: z.unknown() })).optional() }),
});
export type ActivityEvent = z.infer<typeof activityEventSchema>;
const actionLabels: Record<string, string> = {
  "delivery.job_created": "Job created", "delivery.job_deleted": "Job deleted", "delivery.job_archived": "Job removed from planning", "delivery.job_restored": "Job restored",
  "delivery.job_scheduled": "Job scheduled", "delivery.job_moved": "Job moved to another run", "delivery.job_unscheduled": "Job returned to inbox",
  "delivery.address_added": "Address added", "delivery.address_changed": "Address changed", "delivery.address_removed": "Address removed",
  "delivery.address_verified": "Address verified and route estimate updated", "delivery.address_verification_failed": "Address verification failed",
  "delivery.job_loaded": "Marked loaded", "delivery.loading_cleared": "Loading check cleared", "delivery.job_updated": "Job details updated",
  "delivery.job_completed": "Job completed", "delivery.completion_updated": "Completion corrected", "delivery.completion_removed": "Completion removed",
  "delivery.run_created": "Run created", "delivery.run_rescheduled": "Run rescheduled", "delivery.run_updated": "Run details updated", "delivery.run_deleted": "Run deleted",
};
export function words(value: string) { return value.replaceAll("_", " ").replaceAll(".", " · "); }
export function eventLabel(action: string) { return actionLabels[action] || words(action); }
export function eventActor(event: ActivityEvent) { return event.actor_type === "system" ? "System" : event.metadata.actor_name || (event.actor_type === "integration" ? "Integration" : "Unknown actor"); }
export function displayValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "Not set";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return typeof value === "string" || typeof value === "number" ? String(value) : JSON.stringify(value);
}
export function activityTime(value: string) { return new Intl.DateTimeFormat("en-US", { timeZone: "America/Phoenix", dateStyle: "medium", timeStyle: "short" }).format(new Date(value)); }
export function searchPage(value: string | undefined) { return Math.min(10000, Math.max(1, Number.parseInt(value || "1", 10) || 1)); }

// Future task integration: metadata.production_event_id links an audit entry to
// its retained production_job_events record. The private DB adapter normalizes
// both sources and deduplicates that link; no task writes occur in delivery UI.
