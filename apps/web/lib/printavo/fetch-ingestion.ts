import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchPrintavoOrdersPage, PrintavoHttpError } from "./client.ts";
import { printavoFetchConfigSchema, type PrintavoFetchConfig } from "./fetch-schedule.ts";

type FetchResult = { syncRunId: string | null; pagesFetched: number; scannedOrders: number; snapshotsStored: number; coverageLimited: boolean; skipped?: string };
const claimSchema = z.union([z.object({ skip_reason: z.enum(["running", "cooldown", "already_checked", "vendor_cooldown"]) }), z.object({ run_id: z.guid(), lease: z.guid() })]);
const pageSchema = z.object({
  data: z.array(z.object({ id: z.number().int().positive().max(Number.MAX_SAFE_INTEGER) }).passthrough()),
  meta: z.object({ total_pages: z.number().int().nonnegative().optional() }).passthrough().optional(),
});

// Neutral ingestion only. The retained production materializer is intentionally
// absent from this worker, including when retained UI features are enabled.
export async function runCoordinatedPrintavoFetch(client: SupabaseClient, {
  origin, slot = null, options, fetchPage = fetchPrintavoOrdersPage,
  wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms)),
}: {
  origin: "manual" | "scheduled"; slot?: string | null; options: PrintavoFetchConfig["fetch"];
  fetchPage?: typeof fetchPrintavoOrdersPage; wait?: (ms: number) => Promise<void>;
}): Promise<FetchResult> {
  const settings = printavoFetchConfigSchema.shape.fetch.parse(options);
  const claimed = await client.rpc("printavo_begin_fetch", { p_slot: slot, p_origin: origin, p_options: settings });
  const parsedClaim = claimSchema.safeParse(claimed.data);
  if (claimed.error || !parsedClaim.success) throw new Error("The shared Printavo fetch could not be started.");
  const result: FetchResult = { syncRunId: null, pagesFetched: 0, scannedOrders: 0, snapshotsStored: 0, coverageLimited: false };
  const claim = parsedClaim.data;
  if ("skip_reason" in claim) return { ...result, skipped: claim.skip_reason };
  result.syncRunId = claim.run_id;
  try {
    for (let page = 1; page <= settings.maxPages; page++) {
      if (page > 1) await wait(settings.pageDelayMs);
      const response = pageSchema.parse(await fetchPage({ page, ...settings, maxRetryDelayMs: 10000, sortColumn: "updated_at", direction: "desc" }));
      result.pagesFetched++;
      if (response.data.length > settings.perPage) throw new Error("The vendor returned an oversized order page.");
      if (!response.data.length) break;
      const stored = await client.rpc("printavo_store_fetch_page", { p_run: claim.run_id, p_lease: claim.lease, p_orders: response.data });
      const count = z.object({ stored: z.number().int().nonnegative() }).safeParse(stored.data);
      if (stored.error || !count.success) throw new Error("The fetched order page could not be stored.");
      result.scannedOrders += response.data.length;
      result.snapshotsStored += count.data.stored;
      const more = response.meta?.total_pages !== undefined ? page < response.meta.total_pages : response.data.length === settings.perPage;
      result.coverageLimited = more && page === settings.maxPages;
      if (!more) break;
    }
    const finished = await client.rpc("printavo_finish_fetch", { p_run: claim.run_id, p_lease: claim.lease, p_succeeded: true,
      p_details: { pages_fetched: result.pagesFetched, coverage_limited: result.coverageLimited } });
    if (finished.error || finished.data !== true) throw new Error("The fetch completion could not be recorded.");
    return result;
  } catch (error) {
    // Provider/database bodies and secret-bearing URLs never enter run history
    // or HTTP errors. Page writes already committed remain available.
    await client.rpc("printavo_finish_fetch", { p_run: claim.run_id, p_lease: claim.lease, p_succeeded: false,
      p_details: { pages_fetched: result.pagesFetched, ...(error instanceof PrintavoHttpError && error.retryDelayMs !== null ? { retry_after_ms: Math.min(error.retryDelayMs, 86400000) } : {}) } });
    throw new Error("Printavo fetching failed. Saved orders were preserved. Review the fetch history and try again later.");
  }
}
