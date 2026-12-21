import { createClient } from "@supabase/supabase-js";
import { getSupabaseConfig } from "./config.ts";

export function createWorkerClient() {
  const config = getSupabaseConfig();
  if (process.env.VERCEL && config.target === "local") throw new Error("A Vercel worker requires hosted Supabase.");
  const key = config.target === "local" ? process.env.SUPABASE_LOCAL_SERVICE_ROLE_KEY : process.env.SUPABASE_DEV_SERVICE_ROLE_KEY;
  if (!key) throw new Error("The server-only Supabase worker credential is missing.");
  return createClient(config.url, key, { auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { "x-mythic-source": "integration" } } });
}
