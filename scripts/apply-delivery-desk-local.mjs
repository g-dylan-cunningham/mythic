import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

// Intentionally local Docker only. This never reads a linked Supabase target.
const container = process.env.MYTHIC_LOCAL_DB_CONTAINER || "supabase_db_mythic";
const database = process.env.MYTHIC_DELIVERY_LOCAL_DATABASE || "postgres";
const migrations = [["20261130131640", "delivery_desk_foundation"], ["20261209143648", "delivery_multiple_runs"], ["20261210171830", "audit_activity_foundation"], ["20261211194024", "delivery_printavo_saved_orders"], ["20261218151032", "order_detail_sections_comments"], ["20261218200356", "operations_order_summary"], ["20261218200826", "printavo_fetch_coordination"], ["20261218213424", "printavo_fetch_report"], ["20261219142609", "printavo_fetch_coverage_audit"], ["20261220135929", "employee_order_access_run_names"], ["20261220144224", "operations_workspace_queries"], ["20261220222611", "configurable_order_aging"], ["20261221052006", "account_onboarding_profile_lookup"]];
for (const [version, name] of migrations) {
  const sql = readFileSync(new URL(`../supabase/migrations/${version}_${name}.sql`, import.meta.url), "utf8");
  const encoded = Buffer.from(sql).toString("base64");

  // The SQL and its history entry commit together. Existing local history can be
  // older than the actual schema, so do not replay unrelated pending migrations.
  const transaction = `
  BEGIN;
  DO $$ BEGIN PERFORM pg_advisory_xact_lock(hashtext('mythic.delivery_desk_migration')); END $$;
  SELECT EXISTS (SELECT 1 FROM supabase_migrations.schema_migrations WHERE version = '${version}') AS already_applied \\gset
  \\if :already_applied
    \\echo Delivery Desk migration is already applied; no changes made.
  \\else
  ${sql}
  INSERT INTO supabase_migrations.schema_migrations (version, name, statements)
  VALUES ('${version}', '${name}', ARRAY[convert_from(decode('${encoded}', 'base64'), 'UTF8')]);
    \\echo Delivery Desk schema and migration history are ready.
  \\endif
  COMMIT;
  `;

  try {
    const output = execFileSync("docker", ["exec", "-i", container, "psql", "-X", "--quiet", "-U", "postgres", "-d", database, "-v", "ON_ERROR_STOP=1"], {
      input: transaction, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
    });
    process.stdout.write(output);
  } catch (error) {
    // PostgreSQL can echo a failed SQL statement. Do not dump migration history
    // payloads; keep this failure actionable and preserve the original exit code.
    const detail = String(error.stderr || "").split("\n").filter((line) => /^(ERROR|FATAL|error during connect|Cannot connect)/.test(line)).join("\n");
    console.error("Local Delivery Desk migration did not finish cleanly.");
    if (detail) console.error(detail);
    console.error("Schema and history are transactional. Check that local Supabase is running and inspect migration status before retrying.");
    process.exitCode = 1;
  }

  if (process.exitCode) break;
}
