import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getSupabaseConfig } from "./config";
import { randomUUID } from "node:crypto";
import type { ActivitySource } from "@/lib/activity/events";

export const createClient = async (sourceSurface?: ActivitySource) => {
  const cookieStore = await cookies();
  const { publishableKey, url } = getSupabaseConfig();

  return createServerClient(
    url,
    publishableKey,
    {
      // Fixed server-side context accompanies the mutation and its DB-triggered
      // audit record. Never use source labels to authorize access.
      ...(sourceSurface ? { global: { headers: { "x-mythic-source": sourceSurface, "x-mythic-action-id": randomUUID() } } } : {}),
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            // The `setAll` method was called from a Server Component.
            // This can be ignored if you have middleware refreshing
            // user sessions.
          }
        },
      },
    },
  );
};
