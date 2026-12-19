import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { PrintavoOrder } from "./client.ts";
import { summarizeOperationsOrder, summarizeOperationsOrderFacts, summarizeOperationsApparel, type OperationsOrder } from "./operations-orders.ts";
import { summarizePrintavoOrderDetails } from "./order-summary.ts";

export type OperationsSyncRun = { started_at: string; finished_at: string | null; status: string; records_seen: number; coverage_limited?: boolean | null };
export type OperationsOverview = {
  ok: boolean;
  orders: OperationsOrder[];
  totalSaved: number | null;
  truncated: boolean;
  skipped: number;
  latestRun: OperationsSyncRun | null;
  lastSuccess: OperationsSyncRun | null;
  syncHistoryUnavailable: boolean;
};
const OVERVIEW_LIMIT = 500;
const syncSchema = z.object({ started_at: z.string(), finished_at: z.string().nullable(), status: z.string(), records_seen: z.number(), coverage_limited: z.boolean().nullable().optional() });
const overviewSchema = z.object({ rows: z.array(z.object({ payload: z.unknown(), fetched_at: z.string(), printavo_order_id: z.number() })), total_saved: z.number().int().nonnegative(), latest_run: syncSchema.nullable(), last_success: syncSchema.nullable() });

// Only header facts cross the DB boundary on initial load, never full payloads.
const ORDER_SUMMARY_COLUMNS = "printavo_order_id,fetched_at,id:payload->id,visual_id:payload->visual_id,order_nickname:payload->order_nickname,customer:payload->customer,due_date:payload->due_date,orderstatus:payload->orderstatus,orderstatus_id:payload->orderstatus_id,stats:payload->stats,amount_paid:payload->amount_paid,amount_outstanding:payload->amount_outstanding,updated_at:payload->updated_at";

export async function getOperationsOrderSummary(client: SupabaseClient, orderId: number) {
  const result = await client.from("latest_printavo_order_payloads")
    .select(ORDER_SUMMARY_COLUMNS).eq("printavo_order_id", orderId).maybeSingle<PrintavoOrder & { printavo_order_id: number; fetched_at: string }>();
  if (result.error) return { ok: false as const, data: null };
  const row = result.data;
  if (!row) return { ok: true as const, data: null };
  if (row.id !== orderId || row.printavo_order_id !== orderId) return { ok: false as const, data: null };
  return { ok: true as const, data: { order: summarizeOperationsOrderFacts(row, row.fetched_at) } };
}

export async function getOperationsOrderLines(client: SupabaseClient, orderId: number) {
  const result = await client.from("latest_printavo_order_payloads")
    .select("printavo_order_id,fetched_at,lineitems_attributes:payload->lineitems_attributes")
    .eq("printavo_order_id", orderId).maybeSingle<Pick<PrintavoOrder, "lineitems_attributes"> & { printavo_order_id: number; fetched_at: string }>();
  if (result.error) return { ok: false as const, data: null };
  const row = result.data;
  if (!row) return { ok: true as const, data: null };
  if (row.printavo_order_id !== orderId || row.lineitems_attributes != null && !Array.isArray(row.lineitems_attributes)) return { ok: false as const, data: null };
  const payload: PrintavoOrder = { id: orderId, lineitems_attributes: row.lineitems_attributes };
  return { ok: true as const, data: { lines: summarizePrintavoOrderDetails(payload, row.fetched_at).lineItems, apparel: summarizeOperationsApparel(payload, row.fetched_at), fetchedAt: row.fetched_at } };
}

// This is a bounded read of existing snapshots under the signed-in user's RLS.
// No vendor request, privileged client, or production materialization occurs.
export async function getOperationsOverview(client: SupabaseClient): Promise<OperationsOverview> {
  const result = await client.rpc("operations_order_overview");
  const parsed = overviewSchema.safeParse(result.data);
  const data = !result.error && parsed.success ? parsed.data : null;
  const rows = data?.rows ?? [];
  let skipped = 0;
  const orders = rows.slice(0, OVERVIEW_LIMIT).flatMap(row => {
    const value = row.payload;
    if (!value || typeof value !== "object" || !("id" in value) || !Number.isSafeInteger(value.id) || Number(value.id) <= 0 || value.id !== row.printavo_order_id) {
      skipped++;
      return [];
    }
    return [summarizeOperationsOrder(value as PrintavoOrder, row.fetched_at)];
  });
  return {
    ok: !!data, orders: data ? orders : [], totalSaved: data?.total_saved ?? null,
    truncated: rows.length > OVERVIEW_LIMIT || (data?.total_saved ?? 0) > OVERVIEW_LIMIT, skipped,
    latestRun: data?.latest_run ?? null, lastSuccess: data?.last_success ?? null,
    syncHistoryUnavailable: !data,
  };
}
