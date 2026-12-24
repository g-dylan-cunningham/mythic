"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getCurrentProfile } from "@/lib/auth/current-profile";
import { canAccessFeature } from "@/lib/features/feature-flags";
import { runCoordinatedPrintavoFetch } from "@/lib/printavo/fetch-ingestion";
import configInput from "@/config/printavo-fetch.json";
import { printavoFetchConfigSchema } from "@/lib/printavo/fetch-schedule";
import { createClient } from "@/utils/supabase/server";
import { logPrintavoFetch } from "@/lib/printavo/fetch-diagnostics";

export async function runManualPrintavoFetch(form: FormData) {
  const { profile } = await getCurrentProfile();

  if (!canAccessFeature(profile, "printavoFetching")) {
    redirect("/dashboard");
  }

  const size = Number(form.get("limit") ?? 10);
  if (![10, 25, 100].includes(size)) redirect("/reporting/printavo-sync?error=invalid_size");
  let redirectUrl = "/reporting/printavo-sync";
  let ingestionStarted = false;

  try {
    const supabase = await createClient("integration");
    const options = { ...printavoFetchConfigSchema.parse(configInput).fetch, maxPages: 1, perPage: size };
    ingestionStarted = true;
    const result = await runCoordinatedPrintavoFetch(supabase, {
      origin: "manual",
      options,
    });

    redirectUrl = result.skipped ? `/reporting/printavo-sync?skipped=${result.skipped}` : `/reporting/printavo-sync?scanned=${result.scannedOrders}&snapshots=${result.snapshotsStored}&pages=${result.pagesFetched}&syncRunId=${result.syncRunId}`;
    if (!result.skipped) { revalidatePath("/dashboard"); revalidatePath("/orders", "layout"); }
  } catch (error) {
    if (!ingestionStarted) logPrintavoFetch("failed", { origin: "manual", stage: "worker_setup" }, error);
    const message =
      ingestionStarted && error instanceof Error ? error.message : "Printavo fetch could not be started. Please try again later.";

    redirectUrl = `/reporting/printavo-sync?error=${encodeURIComponent(message)}`;
  }

  redirect(redirectUrl);
}
