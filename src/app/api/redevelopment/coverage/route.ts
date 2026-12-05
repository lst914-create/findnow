import { NextResponse } from "next/server";
import { getR2JsonObject, isR2TransactionArchiveConfigured } from "@/lib/r2TransactionArchive";

export const dynamic = "force-dynamic";

type Manifest = {
  datasetId: string;
  fetchedAt: string;
  expectedCount: number | null;
  receivedCount: number;
  sourceDigest: string;
  provinceCounts: Record<string, number>;
  matchCounts: { matched: number; ambiguous: number; unmatched: number };
  missingRequired: number;
  coordinatesAvailable: boolean;
};

export async function GET() {
  if (!isR2TransactionArchiveConfigured()) {
    return NextResponse.json({ configured: false, loaded: false, reason: "R2_NOT_CONFIGURED" }, { headers: { "Cache-Control": "no-store" } });
  }
  try {
    const manifest = await getR2JsonObject<Manifest | null>("redevelopment/national-baseline/v1/manifest.json.gz", null);
    return NextResponse.json({ configured: true, loaded: Boolean(manifest), ...(manifest || {}) }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ configured: true, loaded: false, reason: "R2_READ_FAILED" }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
