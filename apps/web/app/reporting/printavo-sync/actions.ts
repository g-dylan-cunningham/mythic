"use server";

import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/current-profile";
import { canAccessFeature } from "@/lib/features/feature-flags";
import { runCoordinatedPrintavoFetch } from "@/lib/printavo/fetch-ingestion";
import configInput from "@/config/printavo-fetch.json";
import { printavoFetchConfigSchema } from "@/lib/printavo/fetch-schedule";
import { createClient } from "@/utils/supabase/server";

export async function runManualPrintavoFetch() {
  const { profile } = await getCurrentProfile();

  if (!canAccessFeature(profile, "printavoFetching")) {
    redirect("/dashboard");
  }

  const supabase = await createClient();
  let redirectUrl = "/reporting/printavo-sync";

  try {
    const result = await runCoordinatedPrintavoFetch(supabase, {
      origin: "manual",
      options: { ...printavoFetchConfigSchema.parse(configInput).fetch, maxPages: 1, perPage: 10 },
    });

    redirectUrl = result.skipped ? `/reporting/printavo-sync?skipped=${result.skipped}` : `/reporting/printavo-sync?scanned=${result.scannedOrders}&snapshots=${result.snapshotsStored}&pages=${result.pagesFetched}&syncRunId=${result.syncRunId}`;
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unknown Printavo sync error.";

    redirectUrl = `/reporting/printavo-sync?error=${encodeURIComponent(message)}`;
  }

  redirect(redirectUrl);
}
