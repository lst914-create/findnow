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

type LocalReviewRow = {
  id: string;
  sourceId: string;
  sourceName: string;
  province: string;
  municipality: string;
  projectName: string;
  projectType: string;
  stage: string;
  issuedAt: string;
  sourceUpdatedAt: string;
  sourceRecordId: string;
  sourceUrl: string;
  matchStatus: "matched" | "ambiguous" | "unmatched";
  matchedZoneIds: string[];
  reviewClass?: "likely_redevelopment" | "needs_review" | "not_redevelopment";
  reviewReasons?: string[];
};
type Snapshot = { fetchedAt: string; records: ReviewRow[] };
type LocalSnapshot = { fetchedAt: string; records: LocalReviewRow[] };

export async function GET(request: NextRequest) {
  if (!await isAdminRequest(request)) return NextResponse.json({ error: "인증이 필요합니다." }, { status: 401 });
  if (!isR2TransactionArchiveConfigured()) return NextResponse.json({ error: "R2 저장소가 설정되지 않았습니다." }, { status: 503 });
  try {
    const params = new URL(request.url).searchParams;
    if (params.get("source") === "local") {
      const localSnapshot = await getR2JsonObject<LocalSnapshot | null>("redevelopment/local-sources/v1/current.json.gz", null);
      if (!localSnapshot) return NextResponse.json({ loaded: false, records: [] });
      const reviewClass = params.get("reviewClass") || "needs_review";
      const allowedReviewClasses = ["likely_redevelopment", "needs_review", "not_redevelopment"];
      if (!allowedReviewClasses.includes(reviewClass)) return NextResponse.json({ error: "reviewClass가 올바르지 않습니다." }, { status: 400 });
      const sourceId = params.get("sourceId");
      const page = Math.max(1, Number(params.get("page")) || 1);
      const pageSize = Math.min(500, Math.max(1, Number(params.get("pageSize")) || 100));
      const filtered = localSnapshot.records.filter((row) => {
        const effectiveClass = row.reviewClass || (row.sourceId === "local-standard-national" ? "likely_redevelopment" : "needs_review");
        return effectiveClass === reviewClass && (!sourceId || row.sourceId === sourceId);
      });
      const records = filtered.slice((page - 1) * pageSize, page * pageSize).map((row) => row.reviewClass ? row : ({
        ...row,
        reviewClass: row.sourceId === "local-standard-national" ? "likely_redevelopment" as const : "needs_review" as const,
        reviewReasons: ["이전 원장에 분류 근거가 없어 원문 재검수가 필요합니다."],
      }));
      return NextResponse.json({ loaded: true, source: "local-government", fetchedAt: localSnapshot.fetchedAt, reviewClass, sourceId, count: filtered.length, page, pageSize, records }, { headers: { "Cache-Control": "no-store" } });
    }
    const snapshot = await getR2JsonObject<Snapshot | null>("redevelopment/national-baseline/v1/current.json.gz", null);
    if (!snapshot) return NextResponse.json({ loaded: false, records: [] });
    const status = params.get("status") || "unmatched";
    const allowed = ["unmatched", "ambiguous", "matched"];
    if (!allowed.includes(status)) return NextResponse.json({ error: "status는 unmatched, ambiguous, matched 중 하나여야 합니다." }, { status: 400 });
    const records = snapshot.records.filter((row) => row.mapMatch === status);
    return NextResponse.json({ loaded: true, fetchedAt: snapshot.fetchedAt, status, count: records.length, records }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "R2 전국 정비사업 검수 목록을 읽지 못했습니다." }, { status: 502 });
  }
}
