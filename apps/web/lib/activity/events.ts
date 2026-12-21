import { z } from "zod";
import { businessDate, DELIVERY_TIMEZONE } from "../delivery/policy.ts";
import { shiftDate } from "../delivery/planning.ts";

export const ACTIVITY_DOMAINS = ["delivery", "apparel", "production", "tasks", "accounts", "shipping", "orders"] as const;
export const ACTIVITY_SOURCES = ["delivery_desk", "driver_checklist", "customer_profile", "order_details", "admin", "integration"] as const;
export type ActivitySource = typeof ACTIVITY_SOURCES[number];
export const JOB_STATUSES = ["unscheduled", "scheduled", "loaded", "completed", "archived"] as const;
export const activityEventSchema = z.object({
  id: z.uuid(), created_at: z.string(), action: z.string(), source_surface: z.string(), actor_type: z.string(),
  actor_user_id: z.string().nullable().optional(), group_id: z.string().nullable(), domain: z.string().nullable(), related_domains: z.array(z.string()), category: z.string().optional(),
  metadata: z.object({ label: z.string().optional(), job_id: z.string().optional(), job_ids: z.array(z.string()).optional(), actor_name: z.string().optional(),
    actor_department: z.string().optional(), previous_run_label: z.string().optional(), next_run_label: z.string().optional(), initiator_name: z.string().optional(), reason: z.string().optional(),
    visual_id: z.string().optional(), order_id: z.string().optional(), comment_id: z.string().optional(),
    changes: z.record(z.string(), z.object({ before: z.unknown(), after: z.unknown() })).nullish().transform(value => value ?? undefined) }),
});
export type ActivityEvent = z.infer<typeof activityEventSchema>;
const actionLabels: Record<string, string> = {
  "printavo.order_imported": "Order imported from Printavo", "printavo.order_updated": "Order updated from Printavo",
  "printavo.fetch_started": "Printavo fetch started", "printavo.fetch_completed": "Printavo fetch completed", "printavo.fetch_failed": "Printavo fetch failed",
  "orders.comment_created": "Comment added", "orders.comment_edited": "Comment edited",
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
export function eventActor(event: ActivityEvent) {
  if (event.actor_type === "system") return "System";
  if (event.actor_type === "integration") return "Integration";
  return event.metadata.actor_name || "Unknown actor";
}
export function actorKind(event: ActivityEvent) {
  return ({ human: "Person", system: "Automated", integration: "Integration" } as Record<string, string>)[event.actor_type] || "Actor not recorded";
}
export function activitySource(value: string) {
  return ({ delivery_desk: "Delivery Desk", driver_checklist: "Driver Checklist", customer_profile: "Customer Profile", order_details: "Order Details", admin: "Admin", integration: "Integration", unknown: "Source not recorded" } as Record<string, string>)[value] || words(value);
}
export function displayValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "Not set";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return typeof value === "string" || typeof value === "number" ? String(value) : JSON.stringify(value);
}
export function activityTime(value: string) { return new Intl.DateTimeFormat("en-US", { timeZone: DELIVERY_TIMEZONE, dateStyle: "medium", timeStyle: "short" }).format(new Date(value)); }
export function activityClock(value: string) { return new Intl.DateTimeFormat("en-US", { timeZone: DELIVERY_TIMEZONE, hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(new Date(value)); }
export function activityExactTime(value: string) {
  return new Intl.DateTimeFormat("en-US", { timeZone: DELIVERY_TIMEZONE, year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit", timeZoneName: "short" }).format(new Date(value));
}
export function activityDate(value: string) {
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  if (!Number.isFinite(Date.parse(dateOnly ? `${value}T12:00:00Z` : value))) return "Not recorded";
  return new Intl.DateTimeFormat("en-US", { timeZone: dateOnly ? "UTC" : DELIVERY_TIMEZONE, year: "numeric", month: "short", day: "numeric" }).format(new Date(dateOnly ? `${value}T12:00:00Z` : value));
}
export function activityDayLabel(day: string, now = new Date()) {
  const today = businessDate(now);
  return day === today ? "Today" : day === shiftDate(today, -1) ? "Yesterday" : new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long" }).format(new Date(`${day}T12:00:00Z`));
}

export type ActivityDay = { date: string; groups: { key: string; events: ActivityEvent[] }[] };
export function groupActivity(events: ActivityEvent[]): ActivityDay[] {
  const days: ActivityDay[] = [];
  // Preserve the reader's newest-first ordering and pagination. Only adjacent
  // records with the same explicit action ID are grouped; proximity isn't proof.
  for (const event of events) {
    const date = businessDate(new Date(event.created_at));
    let day = days.at(-1);
    if (!day || day.date !== date) { day = { date, groups: [] }; days.push(day); }
    const previous = day.groups.at(-1);
    if (event.group_id && previous?.events[0].group_id === event.group_id) previous.events.push(event);
    else day.groups.push({ key: event.id, events: [event] });
  }
  return days;
}

const fieldLabels: Record<string, string> = {
  status_id: "Printavo status ID", status_name: "Printavo status", paid: "Printavo paid flag", amount_paid: "Amount paid", amount_outstanding: "Balance outstanding",
  order_total: "Order total", due_date: "Order due date", order_name: "Order name", line_count: "Apparel line count", garment_flags: "Garment flags (line counts)",
  overview: "Job overview", customer_name: "Customer", visual_id: "Invoice", address: "Destination", zone: "Delivery zone", loaded: "Loading check",
  fee_label: "Delivery fee", stop_type: "Stop type", round_trip_miles: "Estimated round-trip distance", round_trip_minutes: "Estimated round-trip drive",
  salesperson_name: "Salesperson", driver_name: "Driver", run_name: "Run name", departure_time: "Departure time", delivery_date: "Run date",
  carton_count: "Cartons", item_quantity: "Items", time_window: "Time window", contact_name: "Contact", contact_phone: "Contact phone",
  driver_instructions: "Driver instructions", other_details: "Other details", address_error: "Address verification issue", archived_at: "Removed from planning",
};
export function activityField(field: string) { return fieldLabels[field] || words(field).replace(/^./, letter => letter.toUpperCase()); }
export function activityValue(field: string, value: unknown) {
  if (typeof value === "string" && field === "due_date") return activityDate(value.slice(0, 10));
  if (["amount_paid", "amount_outstanding", "order_total"].includes(field) && (typeof value === "number" || typeof value === "string" && value.trim())) {
    const amount = Number(value);
    if (Number.isFinite(amount)) return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(amount);
  }
  if (field === "garment_flags" && value && typeof value === "object" && !Array.isArray(value)) {
    return Object.entries(value).map(([flag, count]) => `${words(flag)}: ${displayValue(count)}`).join(" · ") || "None recorded";
  }
  if (typeof value === "number" && field === "round_trip_miles") return `${value} mi`;
  if (typeof value === "number" && field === "round_trip_minutes") return `${value} min`;
  if (typeof value === "string" && field === "delivery_date") return activityDate(value);
  return displayValue(value);
}
export function eventSummary(event: ActivityEvent) {
  const changes = event.metadata.changes || {};
  switch (event.action) {
    case "printavo.order_imported": return "Saved this order from Printavo for the first time.";
    case "printavo.order_updated": return "Saved refreshed Printavo order data. Delivery scheduling is managed separately.";
    case "orders.comment_created": return "Added an internal comment to this order.";
    case "orders.comment_edited": return "Edited an internal order comment.";
    case "delivery.job_created": return `Created this delivery job${event.metadata.visual_id ? ` for invoice #${event.metadata.visual_id}` : ""}.`;
    case "delivery.job_scheduled": return `Scheduled for ${event.metadata.next_run_label || "a delivery run"}.`;
    case "delivery.job_moved": return `Moved from ${event.metadata.previous_run_label || "the previous run"} to ${event.metadata.next_run_label || "another run"}.`;
    case "delivery.job_unscheduled": return `Returned this job${event.metadata.previous_run_label ? ` from ${event.metadata.previous_run_label}` : ""} to the unscheduled inbox.`;
    case "delivery.address_added": case "delivery.address_changed": return changes.address?.after ? `Set the delivery destination to ${displayValue(changes.address.after)}.` : "Updated the delivery destination.";
    case "delivery.address_removed": return "Removed the delivery destination.";
    case "delivery.address_verified": return "Verified the destination and refreshed its zone and driving estimate.";
    case "delivery.address_verification_failed": return "The destination needs attention before dispatch.";
    case "delivery.job_loaded": return "Checked that this job is loaded and ready for the run.";
    case "delivery.loading_cleared": return "Cleared the job’s loading check.";
    case "delivery.job_completed": return "Recorded completion of this job.";
    case "delivery.completion_updated": return "Corrected the saved completion record.";
    case "delivery.completion_removed": return "Removed the completion record; this job is no longer marked completed.";
    case "delivery.job_archived": return "Removed this job from active planning; its history is retained.";
    case "delivery.job_restored": return "Restored this job to delivery planning.";
    case "delivery.run_rescheduled": return `Changed the run date from ${activityDate(String(changes.delivery_date?.before || ""))} to ${activityDate(String(changes.delivery_date?.after || ""))}.`;
    case "delivery.run_updated": {
      if (changes.driver_name) return changes.driver_name.after ? `Assigned ${displayValue(changes.driver_name.after)} as the run's driver.` : "Cleared the run's driver assignment.";
      if (changes.run_name) return `Renamed the run to ${displayValue(changes.run_name.after)}.`;
      return "Updated the run's departure or handoff details.";
    }
    case "delivery.job_updated": return `Updated ${Object.keys(changes).filter(field => !["place_id", "route_id"].includes(field)).slice(0, 3).map(field => activityField(field).toLowerCase()).join(", ") || "the job details"}.`;
    default: return null;
  }
}
export function searchPage(value: string | undefined) { return Math.min(10000, Math.max(1, Number.parseInt(value || "1", 10) || 1)); }

// Future task integration: metadata.production_event_id links an audit entry to
// its retained production_job_events record. The private DB adapter normalizes
// both sources and deduplicates that link; no task writes occur in delivery UI.
