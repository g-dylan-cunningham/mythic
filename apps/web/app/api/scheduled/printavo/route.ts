import { timingSafeEqual } from "node:crypto";
import configInput from "@/config/printavo-fetch.json";
import { featureFlags } from "@/lib/features/feature-flags";
import { printavoFetchConfigSchema, scheduledPrintavoContext } from "@/lib/printavo/fetch-schedule";
import { runCoordinatedPrintavoFetch } from "@/lib/printavo/fetch-ingestion";
import { createWorkerClient } from "@/utils/supabase/worker";

export const runtime = "nodejs";
export const maxDuration = 180;
const headers = { "Cache-Control": "private, no-store" };
export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  const token = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  if (!secret || secret.length < 16 || Buffer.byteLength(token) !== Buffer.byteLength(expected) || !timingSafeEqual(Buffer.from(token), Buffer.from(expected))) {
    return Response.json({ error: "Unauthorized." }, { status: 401, headers });
  }
  if (!featureFlags.printavoScheduledFetching || process.env.VERCEL_ENV !== "production") return Response.json({ skipped: "disabled" }, { headers });
  const config = printavoFetchConfigSchema.parse(configInput);
  const context = scheduledPrintavoContext(request.headers, config);
  if (!context) return Response.json({ skipped: "outside_schedule_or_stale" }, { headers });
  try {
    const result = await runCoordinatedPrintavoFetch(createWorkerClient(), { origin: "scheduled", slot: context.slot, options: config.fetch, coverage: config.coverage });
    return Response.json(result, { headers });
  } catch {
    return Response.json({ error: "Printavo sync could not finish. Review the fetch history." }, { status: 503, headers });
  }
}
