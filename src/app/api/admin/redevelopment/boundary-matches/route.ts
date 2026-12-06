import { NextRequest, NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/adminAuth";
import { getBoundaryTile, listObservedBoundaryFeatures, saveBoundaryTile, type BoundaryReviewStatus } from "@/lib/redevelopmentBoundaryMatches";
import { isR2TransactionArchiveConfigured } from "@/lib/r2TransactionArchive";
import { REDEVELOPMENT_DATA } from "@/lib/redevelopment";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  if (!await isAdminRequest(request)) return NextResponse.json({ error: "인증이 필요합니다." }, { status: 401 });
  if (!isR2TransactionArchiveConfigured()) return NextResponse.json({ error: "R2 저장소가 설정되지 않았습니다." }, { status: 503 });
  try {
    const params = request.nextUrl.searchParams;
    const query = (params.get("q") || "").trim().toLocaleLowerCase("ko-KR");
    const status = params.get("status") || "needs_review";
    if (!["all", "needs_review", "confirmed", "rejected"].includes(status)) return NextResponse.json({ error: "검수 상태가 올바르지 않습니다." }, { status: 400 });
    const all = await listObservedBoundaryFeatures();
    const filtered = all.filter((record) => (status === "all" || record.reviewStatus === status) && (!query || `${record.sourceName} ${Object.values(record.sourceAttributes).join(" ")}`.toLocaleLowerCase("ko-KR").includes(query)));
    const page = Math.max(1, Number(params.get("page")) || 1);
    const pageSize = Math.min(200, Math.max(1, Number(params.get("pageSize")) || 50));
    const counts = { needs_review: all.filter((row) => row.reviewStatus === "needs_review").length, confirmed: all.filter((row) => row.reviewStatus === "confirmed").length, rejected: all.filter((row) => row.reviewStatus === "rejected").length };
    return NextResponse.json({ loaded: true, completeness: "관리자 계정으로 지도를 열어 VWorld가 조회된 범위만 저장합니다. 미조회 지역은 원장에 없으며 전국 완전성을 의미하지 않습니다.", total: all.length, counts, page, pageSize, records: filtered.slice((page - 1) * pageSize, page * pageSize), zones: REDEVELOPMENT_DATA.map(({ id, name, district, type }) => ({ id, name, district, type })) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "경계 매칭 원장을 읽지 못했습니다." }, { status: 502 });
  }
}

export async function PATCH(request: NextRequest) {
  if (!await isAdminRequest(request)) return NextResponse.json({ error: "인증이 필요합니다." }, { status: 401 });
  if (!isR2TransactionArchiveConfigured()) return NextResponse.json({ error: "R2 저장소가 설정되지 않았습니다." }, { status: 503 });
  let body: { id?: string; tileKey?: string; reviewStatus?: BoundaryReviewStatus; matchedZoneId?: string | null };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "요청 형식을 확인해 주세요." }, { status: 400 }); }
  if (!body.id || !body.tileKey || !["needs_review", "confirmed", "rejected"].includes(String(body.reviewStatus))) return NextResponse.json({ error: "경계 ID, 격자, 검수 상태가 필요합니다." }, { status: 400 });
  if (body.reviewStatus === "confirmed" && !REDEVELOPMENT_DATA.some((zone) => zone.id === body.matchedZoneId)) return NextResponse.json({ error: "목록에서 연결할 사업을 선택해 주세요." }, { status: 400 });
  try {
    const tile = await getBoundaryTile(body.tileKey);
    if (!tile) return NextResponse.json({ error: "해당 지도 격자의 관측 자료가 없습니다. 관리자 계정으로 지도를 먼저 열어주세요." }, { status: 404 });
    const record = tile.features.find((row) => row.id === body.id);
    if (!record) return NextResponse.json({ error: "경계 자료를 찾을 수 없습니다." }, { status: 404 });
    record.reviewStatus = body.reviewStatus!;
    record.matchedZoneId = body.reviewStatus === "confirmed" ? body.matchedZoneId! : null;
    record.reviewedAt = new Date().toISOString();
    tile.updatedAt = record.reviewedAt;
    await saveBoundaryTile(tile);
    return NextResponse.json({ saved: true, record: { id: record.id, reviewStatus: record.reviewStatus, matchedZoneId: record.matchedZoneId, reviewedAt: record.reviewedAt } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "검수 결과를 저장하지 못했습니다." }, { status: 502 });
  }
}
