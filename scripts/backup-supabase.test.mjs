import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import test from "node:test";
import { createBackup, parseArguments } from "./backup-supabase.mjs";

const project = "abcdefghijklmnopqrst";
async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "mythic-backup-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const repoRoot = join(root, "repo");
  await mkdir(join(repoRoot, "supabase", ".temp"), { recursive: true });
  await mkdir(join(repoRoot, "supabase", "migrations"));
  await writeFile(join(repoRoot, "supabase", ".temp", "project-ref"), project);
  await writeFile(join(repoRoot, "supabase", "migrations", "20261213000000_fixture.sql"), "-- test migration\nselect 1;\n");
  const calls = [], logs = [];
  const runCommand = async (binary, args) => {
    calls.push({ binary, args });
    if (args[0] === "--version") return { status: 0, stdout: "2.107.0\n" };
    if (binary === "docker") return { status: 0, stdout: "29.0.0\n" };
    assert.deepEqual(args.slice(0, 2), ["db", "dump"], "Only database export commands are allowed");
    await writeFile(args[args.indexOf("--file") + 1], "-- test export\nselect 1;\n");
    return { status: 0, stdout: "", stderr: "" };
  };
  return { repoRoot, backupRoot: join(root, "backups"), runCommand, log: value => logs.push(value), calls, logs };
}

test("argument parsing defaults to hosted and rejects ambiguous or secret-bearing arguments", () => {
  assert.deepEqual(parseArguments([]), { local: false, projectRef: null, help: false });
  assert.equal(parseArguments(["--local"]).local, true);
  assert.equal(parseArguments(["--project-ref", project]).projectRef, project);
  assert.throws(() => parseArguments(["--local", "--project-ref", project]), /not both/);
  assert.throws(() => parseArguments(["--project-ref"]), /20-letter/);
  assert.throws(() => parseArguments(["--db-url", "postgres://user:secret@host/db"]), error => !error.message.includes("secret"));
});

test("successful export creates private, unique folders with all files and matching checksums", async t => {
  const setup = await fixture(t);
  const result = await createBackup({ ...setup, projectRef: project });
  assert.equal(result.manifest.status, "export_complete");
  assert.equal(result.manifest.restoreTested, false);
  assert.equal(result.manifest.target, "hosted");
  assert.equal(result.manifest.projectRef, project);
  assert.ok(!basename(result.directory).startsWith(".incomplete"));
  assert.equal((await stat(setup.backupRoot)).mode & 0o777, 0o700);
  assert.equal((await stat(result.directory)).mode & 0o777, 0o700);
  for (const file of result.manifest.files) {
    const data = await readFile(join(result.directory, file.path));
    assert.equal(file.bytes, data.length);
    assert.equal(file.sha256, createHash("sha256").update(data).digest("hex"));
    assert.equal((await stat(join(result.directory, file.path))).mode & 0o777, 0o600);
  }
  const exports = setup.calls.filter(call => call.args[0] === "db");
  assert.equal(exports.length, 5);
  assert.ok(exports.every(call => call.args.includes("--linked") && !call.args.includes("--local")));
  assert.ok(exports.some(call => call.args.includes("--role-only")));
  assert.equal(exports.filter(call => call.args.includes("supabase_migrations")).length, 2);
  assert.match(await readFile(join(result.directory, "BACKUP.md"), "utf8"), /not a complete Supabase project clone/);
  const second = await createBackup(setup);
  assert.notEqual(second.directory, result.directory, "Repeated backups never overwrite previous runs");
});

test("local export never requires a link and uses only the local target", async t => {
  const setup = await fixture(t);
  await rm(join(setup.repoRoot, "supabase", ".temp", "project-ref"));
  const result = await createBackup({ ...setup, local: true });
  assert.equal(result.manifest.target, "local");
  assert.equal(result.manifest.projectRef, null);
  assert.match(basename(result.directory), /-local-/);
  assert.ok(setup.calls.filter(call => call.args[0] === "db").every(call => call.args.includes("--local") && !call.args.includes("--linked")));
});

test("wrong hosted project fails before any subprocess or backup is created", async t => {
  const setup = await fixture(t);
  await assert.rejects(createBackup({ ...setup, projectRef: "zzzzzzzzzzzzzzzzzzzz" }), /does not match/);
  assert.equal(setup.calls.length, 0);
  await assert.rejects(stat(setup.backupRoot), { code: "ENOENT" });
});

test("failed exports remain visibly incomplete and never disclose subprocess secrets", async t => {
  const setup = await fixture(t);
  const actual = setup.runCommand;
  setup.runCommand = async (binary, args) => {
    if (args.includes("--file") && basename(args.at(-1)) === "data.sql") {
      await writeFile(args.at(-1), "partial");
      return { status: 1, stdout: "", stderr: "postgres://user:SUPER_SECRET@host/db" };
    }
    return actual(binary, args);
  };
  await assert.rejects(createBackup(setup), error => /data.sql failed/.test(error.message) && !error.message.includes("SUPER_SECRET"));
  const entries = await readdir(setup.backupRoot);
  assert.equal(entries.length, 1);
  assert.ok(entries[0].startsWith(".incomplete-"));
  const manifest = JSON.parse(await readFile(join(setup.backupRoot, entries[0], "manifest.json"), "utf8"));
  assert.equal(manifest.status, "incomplete");
  assert.equal(manifest.completedAt, null);
  assert.equal(manifest.files.length, 2);
  assert.ok(!setup.logs.join("\n").includes("SUPER_SECRET"));
  assert.ok(!setup.logs.some(line => line.startsWith("Backup exported:")));
});

test("empty export files never become completed backups", async t => {
  const setup = await fixture(t);
  const actual = setup.runCommand;
  setup.runCommand = async (binary, args) => {
    const result = await actual(binary, args);
    if (args.includes("--file")) await writeFile(args.at(-1), "");
    return result;
  };
  await assert.rejects(createBackup(setup), /missing, empty, or invalid/);
});

test("unsupported CLI majors and unavailable Docker fail before exports", async t => {
  const setup = await fixture(t);
  await assert.rejects(createBackup({ ...setup, runCommand: async () => ({ status: 0, stdout: "3.0.0" }) }), /requires Supabase CLI v2/);
  const actual = setup.runCommand;
  await assert.rejects(createBackup({ ...setup, runCommand: async (binary, args) => binary === "docker" ? { status: 1 } : actual(binary, args) }), /Start Docker Desktop/);
  await assert.rejects(stat(setup.backupRoot), { code: "ENOENT" });
});
