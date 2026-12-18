import { NextRequest, NextResponse } from "next/server";
import { authenticatePartner, partnerMembershipLive } from "@/lib/partnerStore";
import { buildWeeklyReport } from "@/lib/partnerWeeklyReport";

export const maxDuration = 60;

// 공인중개사 회원의 활동 지역 주간 동향 리포트 (주 1회 계산 후 캐시).
export async function GET(request: NextRequest) {
  const profile = await authenticatePartner(request.nextUrl.searchParams.get("partnerId"), request.headers.get("x-partner-secret"));
  if (!profile) return NextResponse.json({ error: "파트너 관리 인증을 확인해 주세요." }, { status: 401 });
  if (profile.role !== "realtor") return NextResponse.json({ error: "공인중개사 회원 전용 기능입니다." }, { status: 403 });
  if (profile.status !== "approved" || !partnerMembershipLive(profile)) return NextResponse.json({ error: "승인과 유료 이용 기간 중에 제공됩니다." }, { status: 403 });
  const region = request.nextUrl.searchParams.get("region")?.trim() || profile.region;
  try {
    const report = await buildWeeklyReport(region);
    if (!report) return NextResponse.json({ error: `활동 지역 "${region}"을 시군구로 찾지 못했습니다. 예: 서울 서초구 반포동` }, { status: 400 });
    return NextResponse.json({ report }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "리포트를 만들지 못했습니다." }, { status: 503 });
  }
}
