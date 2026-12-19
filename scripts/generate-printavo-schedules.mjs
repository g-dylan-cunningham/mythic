import { readFileSync, writeFileSync } from "node:fs";
import { buildPrintavoSchedules } from "../apps/web/lib/printavo/fetch-schedule.ts";

const config = JSON.parse(readFileSync(new URL("../apps/web/config/printavo-fetch.json", import.meta.url), "utf8"));
const destination = new URL("../apps/web/vercel.json", import.meta.url);
let manifest;
try { manifest = JSON.parse(readFileSync(destination, "utf8")); } catch (error) { if (error.code !== "ENOENT") throw error; manifest = { $schema: "https://openapi.vercel.sh/vercel.json" }; }
const preserved = Object.fromEntries(Object.entries(manifest.schedules ?? {}).filter(([name]) => !name.startsWith("printavo-")));
const generated = { ...manifest, schedules: { ...preserved, ...buildPrintavoSchedules(config) } };
const expected = JSON.stringify(generated, null, 2) + "\n";
if (process.argv.includes("--check")) {
  if (readFileSync(destination, "utf8") !== expected) throw new Error("Printavo schedules are out of date. Run npm run printavo:schedule:generate.");
} else writeFileSync(destination, expected);
