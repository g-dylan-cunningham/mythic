import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchPrintavoOrder, fetchPrintavoOrdersPage, PrintavoHttpError } from "./client.ts";
import { printavoFetchConfigSchema, type PrintavoFetchConfig } from "./fetch-schedule.ts";

type FetchResult = { syncRunId: string | null; pagesFetched: number; scannedOrders: number; snapshotsStored: number; coverageLimited: boolean; skipped?: string };
const claimSchema = z.union([z.object({ skip_reason: z.enum(["running", "cooldown", "already_checked", "vendor_cooldown"]) }), z.object({ run_id: z.guid(), lease: z.guid(), started_at: z.string().optional(), coverage_since: z.string().nullable().optional() })]);
const pageSchema = z.object({
  data: z.array(z.object({ id: z.number().int().positive().max(Number.MAX_SAFE_INTEGER) }).passthrough()),
  meta: z.object({ total_pages: z.number().int().nonnegative().optional() }).passthrough().optional(),
});

// Neutral ingestion only. The retained production materializer is intentionally
// absent from this worker, including when retained UI features are enabled.
export async function runCoordinatedPrintavoFetch(client: SupabaseClient, {
  origin, slot = null, options, coverage, fetchPage = fetchPrintavoOrdersPage, now = Date.now,
  wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms)),
}: {
  origin: "manual" | "scheduled"; slot?: string | null; options: PrintavoFetchConfig["fetch"];
  coverage?: PrintavoFetchConfig["coverage"]; now?: () => number;
  fetchPage?: typeof fetchPrintavoOrdersPage; wait?: (ms: number) => Promise<void>;
}): Promise<FetchResult> {
  const settings = printavoFetchConfigSchema.shape.fetch.parse(options);
  const policy = printavoFetchConfigSchema.shape.coverage.parse(coverage);
  const claimed = await client.rpc("printavo_begin_fetch", { p_slot: slot, p_origin: origin, p_options: { ...settings, ...(origin === "scheduled" ? { coverage: policy } : {}) } });
  const parsedClaim = claimSchema.safeParse(claimed.data);
  if (claimed.error || !parsedClaim.success) throw new Error("The shared Printavo fetch could not be started.");
  const result: FetchResult = { syncRunId: null, pagesFetched: 0, scannedOrders: 0, snapshotsStored: 0, coverageLimited: false };
  const claim = parsedClaim.data;
  if ("skip_reason" in claim) return { ...result, skipped: claim.skip_reason };
  result.syncRunId = claim.run_id;
  const scheduled = origin === "scheduled";
  const boundary = claim.coverage_since ? Date.parse(claim.coverage_since) - policy.overlapSeconds * 1000 : null;
  const deadline = now() + policy.budgetMs;
  const maxPages = scheduled ? policy.maxPages : settings.maxPages;
  const seen = new Set<number>();
  let complete = false;
  let timestampsUsable = true;
  try {
    for (let page = 1; page <= maxPages; page++) {
      // Leave room for a timeout, one bounded retry and DB completion before
      // Vercel's 180-second route budget. An incomplete pass never advances coverage.
      if (scheduled && now() + settings.requestTimeoutMs * 2 + 20000 > deadline) break;
      if (page > 1) await wait(settings.pageDelayMs);
      const response = pageSchema.parse(await fetchPage({ page, ...settings, maxRetryDelayMs: 10000, sortColumn: "updated_at", direction: "desc" }));
      result.pagesFetched++;
      if (response.data.length > settings.perPage) throw new Error("The vendor returned an oversized order page.");
      if (!response.data.length) { complete = true; break; }
      const unique = response.data.filter(order => { if (seen.has(order.id)) return false; seen.add(order.id); return true; });
      const stored = await client.rpc("printavo_store_fetch_page", { p_run: claim.run_id, p_lease: claim.lease, p_orders: unique });
      const count = z.object({ stored: z.number().int().nonnegative() }).safeParse(stored.data);
      if (stored.error || !count.success) throw new Error("The fetched order page could not be stored.");
      result.scannedOrders += unique.length;
      result.snapshotsStored += count.data.stored;
      const more = response.meta?.total_pages !== undefined ? page < response.meta.total_pages : response.data.length === settings.perPage;
      const times = response.data.map(order => typeof order.updated_at === "string" ? Date.parse(order.updated_at) : NaN);
      timestampsUsable &&= times.every((time, index) => Number.isFinite(time) && (index === 0 || time <= times[index - 1]));
      const covered = scheduled && boundary !== null && timestampsUsable && times.at(-1)! <= boundary;
      if (!more || covered) { complete = true; break; }
    }
    result.coverageLimited = !complete;
    const finished = await client.rpc("printavo_finish_fetch", { p_run: claim.run_id, p_lease: claim.lease, p_succeeded: true,
      p_details: { pages_fetched: result.pagesFetched, coverage_limited: result.coverageLimited,
        ...(scheduled ? { coverage_complete: complete, coverage_since: claim.coverage_since ?? null } : {}) } });
    if (finished.error || finished.data !== true) throw new Error("The fetch completion could not be recorded.");
    return result;
  } catch (error) {
    // Provider/database bodies and secret-bearing URLs never enter run history
    // or HTTP errors. Page writes already committed remain available.
    await client.rpc("printavo_finish_fetch", { p_run: claim.run_id, p_lease: claim.lease, p_succeeded: false,
      p_details: { pages_fetched: result.pagesFetched, ...(error instanceof PrintavoHttpError && error.retryDelayMs !== null ? { retry_after_ms: Math.min(error.retryDelayMs, 86400000) } : {}) } });
    throw new Error("Printavo sync failed. Saved orders were preserved. Review the fetch history and try again later.");
  }
}

// Explicit detail-page refresh, sharing the ingestion lease, snapshot comparison,
// audit writers and per-order cooldown. This never calls a vendor write endpoint.
export async function runSinglePrintavoFetch(client: SupabaseClient, orderId: number, {
  fetchOrder = fetchPrintavoOrder,
}: { fetchOrder?: typeof fetchPrintavoOrder } = {}) {
  const id = z.number().int().positive().safe().parse(orderId);
  const claimed = await client.rpc("printavo_begin_fetch", { p_slot: null, p_origin: "order", p_options: { order_id: id } });
  const parsed = claimSchema.safeParse(claimed.data);
  if (claimed.error || !parsed.success) throw new Error("The order refresh could not be started.");
  if ("skip_reason" in parsed.data) return { skipped: parsed.data.skip_reason, updated: false };
  const claim = parsed.data;
  try {
    const order = await fetchOrder(id, { maxRetries: 1, requestTimeoutMs: 20000, retryBaseDelayMs: 5000, maxRetryDelayMs: 10000 });
    if (order.id !== id) throw new Error("Different order returned.");
    const stored = await client.rpc("printavo_store_fetch_page", { p_run: claim.run_id, p_lease: claim.lease, p_orders: [order] });
    const count = z.object({ stored: z.number().int().min(0).max(1) }).safeParse(stored.data);
    if (stored.error || !count.success) throw new Error("The refreshed order could not be stored.");
    const finished = await client.rpc("printavo_finish_fetch", { p_run: claim.run_id, p_lease: claim.lease, p_succeeded: true, p_details: { pages_fetched: 0, coverage_limited: false } });
    if (finished.error || finished.data !== true) throw new Error("Refresh completion unavailable.");
    return { updated: count.data.stored === 1 };
  } catch (error) {
    await client.rpc("printavo_finish_fetch", { p_run: claim.run_id, p_lease: claim.lease, p_succeeded: false,
      p_details: error instanceof PrintavoHttpError && error.retryDelayMs !== null ? { retry_after_ms: Math.min(error.retryDelayMs, 86400000) } : {} });
    throw new Error("Printavo refresh failed. Saved order and delivery details were preserved. Try again later.");
  }
}
