import { NextRequest, NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/adminAuth";
import { getR2JsonObject, isR2TransactionArchiveConfigured } from "@/lib/r2TransactionArchive";

export const dynamic = "force-dynamic";

type ReviewRow = {
  id: string;
  province: string;
  municipality: string;
  zoneName: string;
  stage: string;
  projectType: string;
  implementer: string;
  plannedUnits: number | null;
  mapMatch: "matched" | "ambiguous" | "unmatched";
  matchedZoneIds: string[];
};

type Snapshot = { fetchedAt: string; records: ReviewRow[] };

export async function GET(request: NextRequest) {
  if (!isAdminRequest(request)) return NextResponse.json({ error: "인증이 필요합니다." }, { status: 401 });
  if (!isR2TransactionArchiveConfigured()) return NextResponse.json({ error: "R2 저장소가 설정되지 않았습니다." }, { status: 503 });
  try {
    const snapshot = await getR2JsonObject<Snapshot | null>("redevelopment/national-baseline/v1/current.json.gz", null);
    if (!snapshot) return NextResponse.json({ loaded: false, records: [] });
    const params = new URL(request.url).searchParams;
    const status = params.get("status") || "unmatched";
    const allowed = ["unmatched", "ambiguous", "matched"];
    if (!allowed.includes(status)) return NextResponse.json({ error: "status는 unmatched, ambiguous, matched 중 하나여야 합니다." }, { status: 400 });
    const records = snapshot.records.filter((row) => row.mapMatch === status);
    return NextResponse.json({ loaded: true, fetchedAt: snapshot.fetchedAt, status, count: records.length, records }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "R2 전국 정비사업 검수 목록을 읽지 못했습니다." }, { status: 502 });
  }
}
