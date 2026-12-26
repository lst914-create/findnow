import { NextRequest, NextResponse } from "next/server";
import { getR2JsonObject } from "@/lib/r2TransactionArchive";
import { regionPriceKey, sigunguOf, type RegionPriceFile } from "@/lib/regionPrice";

/**
 * GET /api/region-price?scope=경기 남양주시
 * 매일 만들어 두는 시·군·구 평당가 파일을 그대로 돌려준다. 주소가 시·군·구별로 같아 CDN에 1시간 보관된다.
 */
export async function GET(request: NextRequest) {
  const scope = (request.nextUrl.searchParams.get("scope") || "").trim();
  const sigungu = scope.length <= 30 ? sigunguOf(scope) : null;
  if (!sigungu) return NextResponse.json({ error: "지역을 확인해 주세요." }, { status: 400 });
  try {
    const file = await getR2JsonObject<RegionPriceFile | null>(regionPriceKey(sigungu), null);
    if (!file) return NextResponse.json({ error: "이 지역의 평당가가 아직 없습니다." }, { status: 404, headers: { "Cache-Control": "public, max-age=60, s-maxage=300" } });
    return NextResponse.json(file, { headers: { "Cache-Control": "public, max-age=600, s-maxage=3600, stale-while-revalidate=86400" } });
  } catch {
    return NextResponse.json({ error: "평당가를 불러오지 못했습니다." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
