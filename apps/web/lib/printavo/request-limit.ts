import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

export type PrintavoRequestGate = { acquire: () => Promise<void>; cooldown: (ms: number) => Promise<void> };
export class PrintavoRequestGateError extends Error {}
const permit = z.object({ granted: z.boolean(), wait_ms: z.number().int().nonnegative() });

// A permit is acquired immediately before EVERY HTTP attempt, not once per
// worker. No future reservations: delayed workers must compete again after
// sleeping, so other instances and Retry-After remain coordinated.
export function createPrintavoRequestGate(client: SupabaseClient, {
  wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms)),
  now = Date.now, maxWaitMs = 10000,
}: { wait?: (ms: number) => Promise<void>; now?: () => number; maxWaitMs?: number } = {}): PrintavoRequestGate {
  async function request(cooldownMs = 0) {
    const result = await client.rpc("printavo_request_permit", { p_cooldown_ms: cooldownMs });
    const parsed = permit.safeParse(result.data);
    if (result.error || !parsed.success) throw new PrintavoRequestGateError("Printavo request coordination is unavailable. No request was sent.");
    return parsed.data;
  }
  return {
    async acquire() {
      const deadline = now() + maxWaitMs;
      for (;;) {
        const result = await request();
        if (result.granted) return;
        if (now() + result.wait_ms > deadline) throw new PrintavoRequestGateError("Printavo is busy or cooling down. Try again shortly.");
        await wait(Math.max(1, result.wait_ms));
      }
    },
    async cooldown(ms) { await request(Math.min(86400000, Math.max(1, Math.ceil(ms)))); },
  };
}

export async function defaultPrintavoRequestGate() {
  // Kept server-side and loaded only for vendor calls; ordinary saved-data
  // reads need neither a privileged client nor a request permit.
  const { createWorkerClient } = await import("../../utils/supabase/worker.ts");
  return createPrintavoRequestGate(createWorkerClient());
}
