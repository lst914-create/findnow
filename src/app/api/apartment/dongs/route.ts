import { NextRequest, NextResponse } from "next/server";
import { listReportDongs } from "@/lib/partnerWeeklyReport";

/** GET ?region=경기 남양주시 → 그 시·군·구에서 아파트 단지가 있는 읍·면·동 목록 */
export async function GET(request: NextRequest) {
  const region = (request.nextUrl.searchParams.get("region") || "").trim().slice(0, 40);
  const result = region ? listReportDongs(region) : null;
  if (!result) return NextResponse.json({ region: null, dongs: [] });
  return NextResponse.json(result, { headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400" } });
}
