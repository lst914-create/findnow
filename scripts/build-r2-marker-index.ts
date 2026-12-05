import * as fs from "node:fs";
import * as path from "node:path";
import { buildR2MarkerIndexes } from "../src/lib/r2MarkerIndexBuilder";
import type { MarkerIndexBuildProgress } from "../src/lib/r2MarkerIndexBuilder";

const STATUS_PATH = path.resolve(process.cwd(), "nationwide-marker-index-status.json");

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const match = line.trim().match(/^([^#=]+)=(.*)$/);
    if (match && !process.env[match[1].trim()]) process.env[match[1].trim()] = match[2].trim();
  }
}

function writeStatus(progress: MarkerIndexBuildProgress | Record<string, unknown>) {
  fs.writeFileSync(STATUS_PATH, JSON.stringify({ ...progress, updatedAt: new Date().toISOString() }, null, 2));
}

async function main() {
  loadEnvLocal();
  const result = await buildR2MarkerIndexes(8, writeStatus);
  console.log(`R2 marker index ${result.stage}: ${result.completedApartments}/${result.apartmentsWithR2Rows} apartments, ${result.completedLawds} districts, ${result.failedApartments} errors.`);
}

main().catch((error) => {
  writeStatus({ stage: "failed", error: error instanceof Error ? error.message : String(error) });
  console.error(error);
  process.exitCode = 1;
});

