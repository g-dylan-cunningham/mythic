import { timingSafeEqual } from "node:crypto";
import configInput from "@/config/printavo-fetch.json";
import { featureFlags } from "@/lib/features/feature-flags";
import { printavoFetchConfigSchema, scheduledPrintavoContext } from "@/lib/printavo/fetch-schedule";
import { runCoordinatedPrintavoFetch } from "@/lib/printavo/fetch-ingestion";
import { createWorkerClient } from "@/utils/supabase/worker";
import { logPrintavoFetch, type PrintavoFetchLogContext } from "@/lib/printavo/fetch-diagnostics";

export const runtime = "nodejs";
export const maxDuration = 180;
const headers = { "Cache-Control": "private, no-store" };
export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  const token = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  if (!secret || secret.length < 16 || Buffer.byteLength(token) !== Buffer.byteLength(expected) || !timingSafeEqual(Buffer.from(token), Buffer.from(expected))) {
    logPrintavoFetch("failed", { origin: "scheduled", stage: "schedule_auth" });
    return Response.json({ error: "Unauthorized." }, { status: 401, headers });
  }
  if (!featureFlags.printavoScheduledFetching || process.env.VERCEL_ENV !== "production") {
    logPrintavoFetch("skipped", { origin: "scheduled", stage: "configuration", skip_reason: "disabled" });
    return Response.json({ skipped: "disabled" }, { headers });
  }
  let setupStage: PrintavoFetchLogContext["stage"] = "configuration";
  let ingestionStarted = false;
  try {
    const config = printavoFetchConfigSchema.parse(configInput);
    setupStage = "schedule_validation";
    const context = scheduledPrintavoContext(request.headers, config);
    if (!context) {
      logPrintavoFetch("skipped", { origin: "scheduled", stage: setupStage, skip_reason: "outside_schedule_or_stale" });
      return Response.json({ skipped: "outside_schedule_or_stale" }, { headers });
    }
    setupStage = "worker_setup";
    const client = createWorkerClient();
    ingestionStarted = true;
    const result = await runCoordinatedPrintavoFetch(client, { origin: "scheduled", slot: context.slot, options: config.fetch, coverage: config.coverage });
    return Response.json(result, { headers });
  } catch (error) {
    // Ingestion logs its own run/stage; avoid a duplicate generic error line.
    if (!ingestionStarted) logPrintavoFetch("failed", { origin: "scheduled", stage: setupStage }, error);
    return Response.json({ error: "Printavo sync could not finish. Review the fetch history." }, { status: 503, headers });
  }
}
