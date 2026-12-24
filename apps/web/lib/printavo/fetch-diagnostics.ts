import { z } from "zod";
import { PrintavoConfigurationError, PrintavoHttpError } from "./client.ts";
import { PrintavoRequestGateError } from "./request-limit.ts";

const stage = z.enum(["configuration", "worker_setup", "schedule_auth", "schedule_validation", "claim", "vendor_request", "vendor_validation", "page_storage", "completion", "failure_recording"]);
const contextSchema = z.object({
  origin: z.enum(["manual", "scheduled", "order"]), stage,
  run_id: z.uuid().optional(), page: z.number().int().positive().optional(),
  pages_fetched: z.number().int().nonnegative().optional(),
  orders_checked: z.number().int().nonnegative().optional(),
  snapshots_stored: z.number().int().nonnegative().optional(),
  duration_ms: z.number().int().nonnegative().optional(),
  coverage_limited: z.boolean().optional(),
  skip_reason: z.enum(["running", "cooldown", "already_checked", "vendor_cooldown", "disabled", "outside_schedule_or_stale"]).optional(),
});
export type PrintavoFetchLogContext = z.infer<typeof contextSchema>;
type FetchLogEvent = "started" | "skipped" | "completed" | "failed";

// A code is useful; provider messages, SQL details, bodies, URLs, headers and
// stacks can contain credentials/customer data and must never be serialized.
function databaseCode(error: unknown) {
  const code = error && typeof error === "object" && "code" in error ? error.code : null;
  return typeof code === "string" && /^(?:[0-9A-Z]{5}|PGRST\d{3})$/.test(code) ? code : undefined;
}
function errorDetails(error: unknown, currentStage: PrintavoFetchLogContext["stage"]) {
  if (error instanceof PrintavoHttpError) return { error_kind: "vendor_http", http_status: Number.isInteger(error.status) && error.status >= 100 && error.status <= 599 ? error.status : undefined };
  if (error instanceof PrintavoConfigurationError) return { error_kind: "vendor_configuration" };
  if (error instanceof PrintavoRequestGateError) return {
    error_kind: "request_gate",
    gate_reason: z.enum(["unavailable", "wait_exceeded", "worker_configuration"]).catch("unavailable").parse(error.reason),
    db_code: databaseCode({ code: error.databaseCode }),
  };
  if (error instanceof z.ZodError) return {
    error_kind: "validation", validation_issue_count: error.issues.length,
    // Codes identify shape/type failures without logging rejected values or
    // arbitrary object keys supplied by the vendor.
    validation_codes: [...new Set(error.issues.map(issue => issue.code))].slice(0, 10),
    validation_paths: error.issues.slice(0, 10).map(issue => issue.path.slice(0, 6).map(key =>
      typeof key === "string" && ["data", "meta", "id", "total_pages", "stored", "run_id", "lease", "skip_reason"].includes(key) ? key : "*").join(".")),
  };
  const code = databaseCode(error);
  if (code) return { error_kind: "database", db_code: code };
  if (error instanceof Error && ["TimeoutError", "AbortError"].includes(error.name)) return { error_kind: "timeout" };
  if (error instanceof SyntaxError && currentStage === "vendor_request") return { error_kind: "vendor_response_parse" };
  if (error instanceof TypeError && currentStage === "vendor_request") return { error_kind: "network_or_configuration" };
  return { error_kind: "unexpected" };
}

// Called only by server-side fetch paths. Parse an explicit allowlist even if
// an untyped caller accidentally supplies an entire request/error object.
export function logPrintavoFetch(event: FetchLogEvent, context: PrintavoFetchLogContext, error?: unknown) {
  const parsed = contextSchema.safeParse(context);
  const details = parsed.success
    ? { event, ...parsed.data, ...(event === "failed" ? errorDetails(error, parsed.data.stage) : {}) }
    : { event: "diagnostic_invalid" };
  const line = `[printavo.fetch] ${JSON.stringify(details)}`;
  if (event === "failed" || !parsed.success) console.error(line);
  else console.info(line);
}
