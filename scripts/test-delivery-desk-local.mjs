import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const container = process.env.MYTHIC_LOCAL_DB_CONTAINER || "supabase_db_mythic";
const database = process.env.MYTHIC_DELIVERY_LOCAL_DATABASE || "postgres";
for (const suite of ["delivery_desk.test.sql", "delivery_runs.test.sql", "audit_activity.test.sql", "delivery_printavo.test.sql", "order_detail.test.sql", "operations_fetch.test.sql", "printavo_fetch_report.test.sql"]) {
  const sql = readFileSync(new URL(`../supabase/tests/${suite}`, import.meta.url), "utf8");

  try {
    // Use pgTAP inside the already-running local Postgres container. This avoids
    // downloading a separate test-runner image. The SQL rolls back its fixtures.
    const output = execFileSync("docker", ["exec", "-i", container, "psql", "-X", "-A", "-t", "--quiet", "-U", "postgres", "-d", database, "-v", "ON_ERROR_STOP=1"], {
      input: sql, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
    });
    const lines = output.split("\n").filter((line) => /^(?:ok |not ok |1\.\.|#)/.test(line));
    process.stdout.write(`${lines.join("\n")}\n`);
    const plan = lines.find((line) => /^1\.\.[0-9]+$/.test(line));
    const checks = lines.filter((line) => /^(?:ok|not ok) [0-9]+/.test(line));
    if (!plan || checks.length !== Number(plan.slice(3)) || checks.some((line) => line.startsWith("not ok"))) {
      process.exitCode = 1;
    }
  } catch (error) {
    console.error("Delivery Desk database checks failed. Ensure local Supabase is running and the migration is applied.");
    const detail = String(error.stderr || "").split("\n").filter((line) => /^(ERROR|FATAL)/.test(line)).join("\n");
    if (detail) console.error(detail);
    process.exitCode = 1;
  }

}
