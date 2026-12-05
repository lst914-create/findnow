import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { getR2GzippedSourceFile, getR2JsonObject } from "../src/lib/r2TransactionArchive";

type Source = { id: string; status: string; fetchedAt: string | null; receivedCount: number; error?: string };
type LocalManifest = {
  fetchedAt?: string;
  activeSourceCount?: number;
  failedSourceCount?: number;
  totalReceived?: number;
  totalUnique?: number;
  sources?: Source[];
  sourceFileMetadata?: Record<string, { objectKey: string; fileRowCount: number; fileSha256: string; sourceModifiedAt: string | null; sourceDataDateMin: string | null; sourceDataDateMax: string | null }>;
};

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const match = line.trim().match(/^([^#=]+)=(.*)$/);
    if (match && !process.env[match[1].trim()]) process.env[match[1].trim()] = match[2].trim().replace(/^['"]|['"]$/g, "");
  }
}

async function main() {
  loadEnvLocal();
  const national = await getR2JsonObject<{ fetchedAt?: string; expectedCount?: number; receivedCount?: number; provinceCounts?: Record<string, number>; matchCounts?: unknown } | null>("redevelopment/national-baseline/v1/manifest.json.gz", null);
  const local = await getR2JsonObject<LocalManifest | null>("redevelopment/local-sources/v1/manifest.json.gz", null);
  const rawSourceFiles: Array<{ id: string; present: boolean; sha256Matches: boolean; byteLength: number }> = [];
  for (const [id, metadata] of Object.entries(local?.sourceFileMetadata || {})) {
    const bytes = await getR2GzippedSourceFile(metadata.objectKey);
    rawSourceFiles.push({
      id,
      present: bytes !== null,
      sha256Matches: Boolean(bytes && createHash("sha256").update(bytes).digest("hex") === metadata.fileSha256),
      byteLength: bytes?.length || 0,
    });
  }
  console.log(JSON.stringify({
    verifiedAt: new Date().toISOString(),
    nationalBaseline: national ? { fetchedAt: national.fetchedAt || null, receivedCount: national.receivedCount || 0, expectedCount: national.expectedCount ?? null, provinceCount: Object.keys(national.provinceCounts || {}).length, provinceCounts: national.provinceCounts || {}, matchCounts: national.matchCounts || null } : null,
    localSources: local ? { fetchedAt: local.fetchedAt || null, totalReceived: local.totalReceived || 0, totalUnique: local.totalUnique || 0, activeSourceCount: local.activeSourceCount || 0, failedSourceCount: local.failedSourceCount || 0, sources: (local.sources || []).map(({ id, status, fetchedAt, receivedCount, error }) => ({ id, status, fetchedAt, receivedCount, error })), sourceFileMetadata: local.sourceFileMetadata || {}, rawSourceFiles } : null,
  }, null, 2));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
