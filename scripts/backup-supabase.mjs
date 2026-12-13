import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { chmod, copyFile, lstat, mkdir, mkdtemp, readFile, readdir, rename, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repository = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const DEFAULT_BACKUP_ROOT = join(homedir(), "workspace", "mythic", "backups");
const EXPORTS = [
  { name: "roles.sql", flags: ["--role-only"] },
  { name: "schema.sql", flags: [] },
  { name: "data.sql", flags: ["--data-only", "--use-copy"] },
  { name: "history_schema.sql", flags: ["--schema", "supabase_migrations"] },
  { name: "history_data.sql", flags: ["--schema", "supabase_migrations", "--data-only", "--use-copy"] },
];

export function parseArguments(argv) {
  const options = { local: false, projectRef: null, help: false };
  for (let index = 0; index < argv.length; index++) {
    const argument = argv[index];
    if (argument === "--help" || argument === "-h") options.help = true;
    else if (argument === "--local") options.local = true;
    else if (argument === "--project-ref") {
      const value = argv[++index];
      if (!value || !/^[a-z]{20}$/.test(value)) throw new Error("--project-ref requires the 20-letter Supabase project reference.");
      options.projectRef = value;
    } else throw new Error("Unknown option. Run npm run supabase:backup -- --help for usage.");
  }
  if (options.local && options.projectRef) throw new Error("Use --local or --project-ref, not both.");
  return options;
}

function command(binary, args, cwd) {
  // Do not put credentials into arguments or logs. Linked-project credentials
  // come from the CLI's existing login/link configuration or its environment.
  // No raw subprocess output is printed: connection errors can contain secrets.
  return spawnSync(binary, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 600_000, maxBuffer: 2 * 1024 * 1024 });
}
async function digest(path) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}
async function recordFile(directory, relativePath) {
  const path = join(directory, relativePath);
  const file = await lstat(path);
  if (!file.isFile() || file.size === 0) throw new Error("An export file was missing, empty, or invalid. The backup is incomplete.");
  await chmod(path, 0o600);
  return { path: relativePath, bytes: file.size, sha256: await digest(path) };
}

export async function createBackup({ local = false, projectRef = null, repoRoot = repository, backupRoot = DEFAULT_BACKUP_ROOT, runCommand = command, log = console.log } = {}) {
  const cli = join(repoRoot, "node_modules", ".bin", "supabase");
  let targetRef = null;
  if (!local) {
    try { targetRef = (await readFile(join(repoRoot, "supabase", ".temp", "project-ref"), "utf8")).trim(); }
    catch { throw new Error("No linked hosted project. Run npm run supabase -- login, then npm run supabase -- link --project-ref YOUR_PROJECT_REF first."); }
    if (!/^[a-z]{20}$/.test(targetRef)) throw new Error("The linked project reference is invalid. Link the intended project again.");
    if (projectRef && targetRef !== projectRef) throw new Error("The linked project does not match --project-ref. No export was started; link the intended project first.");
  }
  const version = await runCommand(cli, ["--version"], repoRoot);
  if (version.status !== 0) throw new Error("The installed Supabase CLI could not run. Check npm dependencies and CLI access.");
  const cliVersion = version.stdout.trim();
  // Use the verified v2 syntax rather than silently changing destinations after
  // a major CLI upgrade. This repository currently installs 2.107.0.
  if (!/^2\.\d+\.\d+$/.test(cliVersion)) throw new Error("This backup script requires Supabase CLI v2. Review the export flags before using another major version.");
  const docker = await runCommand("docker", ["info", "--format", "{{.ServerVersion}}"], repoRoot);
  if (docker.status !== 0) throw new Error("Docker is unavailable. Start Docker Desktop and retry; Supabase uses Docker for database exports.");

  try {
    const root = await lstat(backupRoot);
    if (!root.isDirectory() || root.isSymbolicLink()) throw new Error("The backup destination must be a directory, not a symlink or file.");
  } catch (error) { if (error.code !== "ENOENT") throw error; }
  await mkdir(backupRoot, { recursive: true, mode: 0o700 });
  await chmod(backupRoot, 0o700);
  const startedAt = new Date().toISOString();
  const target = local ? "local" : `hosted-${targetRef}`;
  const prefix = `${startedAt.replaceAll(":", "-")}-${target}-`;
  const directory = await mkdtemp(join(backupRoot, `.incomplete-${prefix}`));
  await chmod(directory, 0o700);
  const manifest = { formatVersion: 1, status: "incomplete", target: local ? "local" : "hosted", projectRef: targetRef, cliVersion, startedAt, completedAt: null, restoreTested: false, files: [] };
  const saveManifest = () => writeFile(join(directory, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n", { mode: 0o600 });
  await saveManifest();
  log(`Backing up ${local ? "the local database" : `hosted project ${targetRef}`}.`);
  log(`Destination: ${backupRoot}`);
  try {
    for (const item of EXPORTS) {
      log(`Exporting ${item.name}…`);
      const result = await runCommand(cli, ["db", "dump", local ? "--local" : "--linked", ...item.flags, "--file", join(directory, item.name)], repoRoot);
      if (result.status !== 0) throw new Error(`Export of ${item.name} failed. Check that the project/database is running and CLI login/link credentials are available, then retry. Raw CLI output was suppressed to protect credentials.`);
      manifest.files.push(await recordFile(directory, item.name));
      await saveManifest();
    }
    // Supabase's logical schema dump excludes managed auth/storage objects.
    // Preserve the project's migration source for recreating custom triggers and
    // policies on those schemas during a separately reviewed restoration.
    const source = join(repoRoot, "supabase", "migrations");
    await mkdir(join(directory, "migrations"), { mode: 0o700 });
    for (const name of (await readdir(source)).filter(name => name.endsWith(".sql")).sort()) {
      if (!(await lstat(join(source, name))).isFile()) throw new Error("A migration source was not a regular file. The backup is incomplete.");
      await copyFile(join(source, name), join(directory, "migrations", name));
      manifest.files.push(await recordFile(directory, join("migrations", name)));
    }
    await writeFile(join(directory, "BACKUP.md"), `# Mythic database export\n\nTarget: ${local ? "LOCAL — not a hosted backup" : targetRef}\nStarted (UTC): ${startedAt}\n\nFiles: roles.sql (database roles), schema.sql (logical schema), data.sql (records), history_schema.sql and history_data.sql (migration bookkeeping). migrations/ preserves repository SQL sources; these may include unapplied migrations and must not be blindly replayed. manifest.json lists sizes and SHA-256 checksums.\n\nThis is a logical export, not a complete Supabase project clone. It excludes uploaded Storage files (photos/signatures), API keys, hosting/Auth settings, and encryption root keys. Custom Auth/Storage triggers and policies may require the included migration sources during restore. Back up Storage objects and configuration separately.\n\nThe exports run sequentially, without a shared cross-file snapshot. Use a quiet period for changes, and use managed backups/PITR for recovery of a busy live database.\n\nAn export completing does not prove recovery works. Restore into a separate test project before relying on this bundle. Do not restore directly over a live database or run migration sources without reviewing existing objects and history.\n\nFiles contain sensitive data. Keep this folder private, outside Git, and copy it to encrypted off-device storage.\n\nReference: https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore\n`, { mode: 0o600 });
    manifest.files.push(await recordFile(directory, "BACKUP.md"));
    manifest.status = "export_complete";
    manifest.completedAt = new Date().toISOString();
    await saveManifest();
    const finalDirectory = join(backupRoot, basename(directory).replace(/^\.incomplete-/, ""));
    await rename(directory, finalDirectory);
    log(`Backup exported: ${finalDirectory}`);
    log("Export checks passed. This backup has not been restore-tested; Storage files and project settings are separate.");
    return { directory: finalDirectory, manifest };
  } catch (error) {
    // A failed or interrupted run never receives a completed folder name.
    manifest.status = "incomplete";
    await saveManifest();
    throw new Error(`${error.message}\nPartial files retained at: ${directory}`);
  }
}

async function main() {
  process.umask(0o077);
  const options = parseArguments(process.argv.slice(2));
  if (options.help) {
    console.log(`Usage: npm run supabase:backup [-- --local | --project-ref REF]\n\nDefault: export the already-linked hosted Supabase database.\n--local: export the local database instead.\n--project-ref REF: require that the linked project matches REF; never relinks.\n\nBackups: ${DEFAULT_BACKUP_ROOT}\nCreates a unique UTC-dated folder per run with private permissions and checksums.\nRequires Docker Desktop, installed npm dependencies, and a running database.\nFor hosted use, log in and link the intended project before running.\nNo migrations, restores, Storage downloads, or database mutations are performed.`);
    return;
  }
  await createBackup(options);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error(`Backup failed: ${error.message}`); process.exitCode = 1; });
}
