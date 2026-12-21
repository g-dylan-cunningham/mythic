import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const container = process.env.MYTHIC_LOCAL_DB_CONTAINER || "supabase_db_mythic";
const database = process.env.MYTHIC_DELIVERY_LOCAL_DATABASE || "postgres";
for (const suite of ["delivery_desk.test.sql", "delivery_runs.test.sql", "audit_activity.test.sql", "delivery_printavo.test.sql", "order_detail.test.sql", "operations_fetch.test.sql", "printavo_fetch_report.test.sql", "printavo_fetch_coverage_audit.test.sql", "employee_order_access.test.sql", "operations_workspace.test.sql", "order_aging.test.sql", "account_onboarding.test.sql"]) {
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

// The database filters and application display must agree for every mapped status.
try {
  const source = readFileSync(new URL('../apps/web/lib/printavo/operations-orders.ts', import.meta.url), 'utf8');
  const expected = [...source.matchAll(/  (\d+): stage\("([^"]+)", "([^"]+)", "[^"]+", (\d+),/g)]
    .map(([, id, label, group, rank]) => ({ id:Number(id),label,group,rank:Number(rank) })).sort((a,b)=>a.id-b.id);
  if (!expected.length) throw new Error('No stage definitions found');
  const query = `select jsonb_agg(jsonb_build_object('id',id,'label',s.stage_label,'group',s.stage_group,'rank',s.stage_rank) order by id) from unnest(array[${expected.map(item=>item.id).join(',')}]) ids(id) cross join lateral printavo_private.workspace_stage(id) s;`;
  const actual = JSON.parse(execFileSync('docker',['exec','-i',container,'psql','-X','-A','-t','--quiet','-U','postgres','-d',database,'-v','ON_ERROR_STOP=1'],{input:query,encoding:'utf8',stdio:['pipe','pipe','pipe']}).trim());
  if (actual.length!==expected.length || actual.some((item,index)=>Object.keys(expected[index]).some(key=>item[key]!==expected[index][key]))) throw new Error('Stage mapping mismatch');
  process.stdout.write(`All ${expected.length} database stage mappings match the application.\n`);
} catch {
  console.error('Database and application stage mapping parity failed. Apply the workspace migration and keep both mappings aligned.');
  process.exitCode=1;
}
