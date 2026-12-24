import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchPrintavoOrder, fetchPrintavoOrdersPage, PrintavoHttpError } from "./client.ts";
import { printavoFetchConfigSchema, type PrintavoFetchConfig } from "./fetch-schedule.ts";
import { logPrintavoFetch, type PrintavoFetchLogContext } from "./fetch-diagnostics.ts";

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
  const started = now();
  const diagnostic: PrintavoFetchLogContext = { origin, stage: "configuration" };
  const result: FetchResult = { syncRunId: null, pagesFetched: 0, scannedOrders: 0, snapshotsStored: 0, coverageLimited: false };
  let claim: { run_id: string; lease: string; coverage_since?: string | null } | undefined;
  logPrintavoFetch("started", diagnostic);
  try {
    const settings = printavoFetchConfigSchema.shape.fetch.parse(options);
    const policy = printavoFetchConfigSchema.shape.coverage.parse(coverage);
    diagnostic.stage = "claim";
    const claimed = await client.rpc("printavo_begin_fetch", { p_slot: slot, p_origin: origin, p_options: { ...settings, ...(origin === "scheduled" ? { coverage: policy } : {}) } });
    const parsedClaim = claimSchema.safeParse(claimed.data);
    if (claimed.error) throw claimed.error;
    if (!parsedClaim.success) throw parsedClaim.error;
    if ("skip_reason" in parsedClaim.data) {
      logPrintavoFetch("skipped", { ...diagnostic, skip_reason: parsedClaim.data.skip_reason });
      return { ...result, skipped: parsedClaim.data.skip_reason };
    }
    claim = parsedClaim.data;
    diagnostic.run_id = claim.run_id;
    result.syncRunId = claim.run_id;
    const scheduled = origin === "scheduled";
    const boundary = claim.coverage_since ? Date.parse(claim.coverage_since) - policy.overlapSeconds * 1000 : null;
    const deadline = now() + policy.budgetMs;
    const maxPages = scheduled ? policy.maxPages : settings.maxPages;
    const seen = new Set<number>();
    let complete = false;
    let timestampsUsable = true;
    for (let page = 1; page <= maxPages; page++) {
      // Leave room for a timeout, one bounded retry and DB completion before
      // Vercel's 180-second route budget. An incomplete pass never advances coverage.
      if (scheduled && now() + settings.requestTimeoutMs * 2 + 20000 > deadline) break;
      if (page > 1) await wait(settings.pageDelayMs);
      diagnostic.page = page;
      diagnostic.stage = "vendor_request";
      const raw = await fetchPage({ page, ...settings, maxRetryDelayMs: 10000, sortColumn: "updated_at", direction: "desc" });
      diagnostic.stage = "vendor_validation";
      const response = pageSchema.parse(raw);
      result.pagesFetched++;
      if (response.data.length > settings.perPage) throw new Error("The vendor returned an oversized order page.");
      if (!response.data.length) { complete = true; break; }
      const unique = response.data.filter(order => { if (seen.has(order.id)) return false; seen.add(order.id); return true; });
      diagnostic.stage = "page_storage";
      const stored = await client.rpc("printavo_store_fetch_page", { p_run: claim.run_id, p_lease: claim.lease, p_orders: unique });
      const count = z.object({ stored: z.number().int().nonnegative() }).safeParse(stored.data);
      if (stored.error) throw stored.error;
      if (!count.success) throw count.error;
      result.scannedOrders += unique.length;
      result.snapshotsStored += count.data.stored;
      const more = response.meta?.total_pages !== undefined ? page < response.meta.total_pages : response.data.length === settings.perPage;
      const times = response.data.map(order => typeof order.updated_at === "string" ? Date.parse(order.updated_at) : NaN);
      timestampsUsable &&= times.every((time, index) => Number.isFinite(time) && (index === 0 || time <= times[index - 1]));
      const covered = scheduled && boundary !== null && timestampsUsable && times.at(-1)! <= boundary;
      if (!more || covered) { complete = true; break; }
    }
    result.coverageLimited = !complete;
    diagnostic.stage = "completion";
    const finished = await client.rpc("printavo_finish_fetch", { p_run: claim.run_id, p_lease: claim.lease, p_succeeded: true,
      p_details: { pages_fetched: result.pagesFetched, coverage_limited: result.coverageLimited,
        ...(scheduled ? { coverage_complete: complete, coverage_since: claim.coverage_since ?? null } : {}) } });
    if (finished.error) throw finished.error;
    if (finished.data !== true) throw new Error("The fetch completion could not be recorded.");
    logPrintavoFetch("completed", { ...diagnostic, pages_fetched: result.pagesFetched, orders_checked: result.scannedOrders,
      snapshots_stored: result.snapshotsStored, coverage_limited: result.coverageLimited, duration_ms: Math.max(0, now() - started) });
    return result;
  } catch (error) {
    // Provider/database bodies and secret-bearing URLs never enter run history
    // or HTTP errors. Page writes already committed remain available.
    logPrintavoFetch("failed", { ...diagnostic, pages_fetched: result.pagesFetched, orders_checked: result.scannedOrders,
      snapshots_stored: result.snapshotsStored, duration_ms: Math.max(0, now() - started) }, error);
    if (claim) await recordFailedFetch(client, claim, diagnostic, {
      pages_fetched: result.pagesFetched,
      ...(error instanceof PrintavoHttpError && error.retryDelayMs !== null ? { retry_after_ms: Math.min(error.retryDelayMs, 86400000) } : {}),
    });
    throw new Error(claim ? "Printavo sync failed. Saved orders were preserved. Review the fetch history and try again later."
      : "The shared Printavo fetch could not be started.");
  }
}

// Explicit detail-page refresh, sharing the ingestion lease, snapshot comparison,
// audit writers and per-order cooldown. This never calls a vendor write endpoint.
export async function runSinglePrintavoFetch(client: SupabaseClient, orderId: number, {
  fetchOrder = fetchPrintavoOrder,
}: { fetchOrder?: typeof fetchPrintavoOrder } = {}) {
  const started = Date.now();
  const diagnostic: PrintavoFetchLogContext = { origin: "order", stage: "configuration" };
  let claim: { run_id: string; lease: string } | undefined;
  logPrintavoFetch("started", diagnostic);
  try {
    const id = z.number().int().positive().safe().parse(orderId);
    diagnostic.stage = "claim";
    const claimed = await client.rpc("printavo_begin_fetch", { p_slot: null, p_origin: "order", p_options: { order_id: id } });
    const parsed = claimSchema.safeParse(claimed.data);
    if (claimed.error) throw claimed.error;
    if (!parsed.success) throw parsed.error;
    if ("skip_reason" in parsed.data) {
      logPrintavoFetch("skipped", { ...diagnostic, skip_reason: parsed.data.skip_reason });
      return { skipped: parsed.data.skip_reason, updated: false };
    }
    claim = parsed.data;
    diagnostic.run_id = claim.run_id;
    diagnostic.stage = "vendor_request";
    const order = await fetchOrder(id, { maxRetries: 1, requestTimeoutMs: 20000, retryBaseDelayMs: 5000, maxRetryDelayMs: 10000 });
    diagnostic.stage = "vendor_validation";
    if (order.id !== id) throw new Error("Different order returned.");
    diagnostic.stage = "page_storage";
    const stored = await client.rpc("printavo_store_fetch_page", { p_run: claim.run_id, p_lease: claim.lease, p_orders: [order] });
    const count = z.object({ stored: z.number().int().min(0).max(1) }).safeParse(stored.data);
    if (stored.error) throw stored.error;
    if (!count.success) throw count.error;
    diagnostic.stage = "completion";
    const finished = await client.rpc("printavo_finish_fetch", { p_run: claim.run_id, p_lease: claim.lease, p_succeeded: true, p_details: { pages_fetched: 0, coverage_limited: false } });
    if (finished.error) throw finished.error;
    if (finished.data !== true) throw new Error("Refresh completion unavailable.");
    logPrintavoFetch("completed", { ...diagnostic, orders_checked: 1, snapshots_stored: count.data.stored, duration_ms: Math.max(0, Date.now() - started) });
    return { updated: count.data.stored === 1 };
  } catch (error) {
    logPrintavoFetch("failed", { ...diagnostic, duration_ms: Math.max(0, Date.now() - started) }, error);
    if (claim) await recordFailedFetch(client, claim, diagnostic,
      error instanceof PrintavoHttpError && error.retryDelayMs !== null ? { retry_after_ms: Math.min(error.retryDelayMs, 86400000) } : {});
    throw new Error(claim ? "Printavo refresh failed. Saved order and delivery details were preserved. Try again later."
      : "The order refresh could not be started.");
  }
}

async function recordFailedFetch(client: SupabaseClient, claim: { run_id: string; lease: string }, context: PrintavoFetchLogContext, details: Record<string, number>) {
  try {
    const result = await client.rpc("printavo_finish_fetch", { p_run: claim.run_id, p_lease: claim.lease, p_succeeded: false, p_details: details });
    if (result.error) throw result.error;
    if (result.data !== true) throw new Error("Failure completion unavailable.");
  } catch (error) {
    // Keep the primary failure visible even if its history write also fails.
    logPrintavoFetch("failed", { ...context, stage: "failure_recording" }, error);
  }
}
