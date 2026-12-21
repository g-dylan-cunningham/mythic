import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

const count = z.number().int().nonnegative();
const run = z.object({ id: z.guid(), started_at: z.string(), finished_at: z.string().nullable(), status: z.string(), records_seen: count,
  records_upserted: count, error_message: z.string().nullable(), trigger: z.string(), coverage_limited: z.boolean().nullable(), coverage_complete: z.boolean().nullable().optional() });
const reportSchema = z.object({
  scope: z.enum(["latest", "today"]), day: z.string(), latest_run_id: z.guid().nullable(), selected_run: run.nullable(), runs: z.array(run),
  stats: z.object({ checks: count, new_orders: count, updated_orders: count, unchanged_orders: count, saved_snapshots: count, unchanged_checks: count.optional() }),
  orders: z.array(z.object({ order_id: z.number().int().positive().safe(), order_number: z.string(), name: z.string(), customer: z.string().nullable(),
    fetched_at: z.string(), sync_run_id: z.guid().nullable(), change_kind: z.enum(["new", "updated", "unchanged"]), latest_fetch: z.boolean().nullable() })),
  total_orders: count, page: z.number().int().positive(), page_size: z.literal(25),
});
export type PrintavoFetchReport = z.infer<typeof reportSchema>;
export type FetchReportFilters = { scope: "latest" | "today"; runId: string | null; page: number };

export function fetchReportFilters(params: Record<string, string | string[] | undefined>): FetchReportFilters {
  const first = (value: string | string[] | undefined) => Array.isArray(value) ? value[0] : value;
  const candidate = first(params.syncRunId);
  const page = Number(first(params.page) ?? 1);
  return { scope: first(params.view) === "today" ? "today" : "latest", runId: z.guid().safeParse(candidate).success ? candidate! : null,
    page: Number.isSafeInteger(page) && page >= 1 && page <= 10000 ? page : 1 };
}

export function fetchReportHref(filters: Partial<FetchReportFilters> = {}) {
  const params = new URLSearchParams();
  if (filters.scope === "today") params.set("view", "today");
  if (filters.scope !== "today" && filters.runId) params.set("syncRunId", filters.runId);
  if (filters.page && filters.page > 1) params.set("page", String(filters.page));
  return `/reporting/printavo-sync${params.size ? `?${params}` : ""}`;
}

// One compact database request on page/filter navigation; no vendor calls,
// full payloads, privileged clients, or browser polling.
export async function getPrintavoFetchReport(client: SupabaseClient, filters: FetchReportFilters, timezone: string) {
  const result = await client.rpc("printavo_fetch_report", { p_scope: filters.scope, p_run_id: filters.scope === "latest" ? filters.runId : null,
    p_page: filters.page, p_timezone: timezone });
  const parsed = reportSchema.safeParse(result.data);
  return !result.error && parsed.success ? parsed.data : null;
}
