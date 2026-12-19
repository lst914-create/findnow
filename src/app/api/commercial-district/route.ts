/**
 * GET /api/commercial-district
 *
 * 특정 좌표 반경 내 상권 업종 분포 및 점포 수를 반환합니다.
 *
 * Query params:
 *   lat      - 위도
 *   lng      - 경도
 *   aptId?   - 단지 ID (lat/lng 대신)
 *   radius?  - 반경 미터 (기본 500)
 */

import { NextRequest, NextResponse } from "next/server";
import { APARTMENTS_DATA } from "@/lib/apartments";
import { makeDataSourceMeta } from "@/types/dataSource";
import { getCommercialDistrictSummary } from "@/lib/commercialStoreStore";
import { fetchSdscStoresFromOpenApi } from "@/lib/commercialApi";
import {
  INDUSTRY_CATEGORY_META,
  type IndustryCategoryCode,
  type IndustryDistributionItem,
  type CommercialActivityLevel,
  type CommercialDistrictResponse,
} from "@/types/commercialDistrict";

// TODO: storeInfoApi.ts 연동 후 실제 소상공인 데이터로 교체
// 현재는 API 구조 기틀만 구축 (빈 응답 + 메타 반환)

async function handleGet(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const aptId = searchParams.get("aptId");
  const radiusM = Number(searchParams.get("radius") ?? 500);

  let baseLat: number, baseLng: number;

  if (aptId) {
    const apt = APARTMENTS_DATA.find((a) => a.id === aptId);
    if (!apt) return NextResponse.json({ error: "apt not found" }, { status: 404 });
    baseLat = apt.lat ?? 0;
    baseLng = apt.lng ?? 0;
  } else {
    baseLat = Number(searchParams.get("lat"));
    baseLng = Number(searchParams.get("lng"));
    if (!baseLat || !baseLng) {
      return NextResponse.json({ error: "lat/lng required" }, { status: 400 });
    }
  }

  // 실시간 상권 점포 수집 및 로컬 저장소 색인 (카카오 로컬 + SDSC 복합)
  try {
    const { fetchKakaoStoresInRadius } = await import("@/lib/commercialApi");
    await fetchKakaoStoresInRadius(baseLat, baseLng, radiusM);
  } catch (e) {
    console.warn("[API/commercial-district] fetchKakaoStoresInRadius failed:", e);
  }
  await fetchSdscStoresFromOpenApi(baseLat, baseLng, radiusM);

  // 상가 데이터 저장소에서 반경 내 점포 집계 조회
  const summary = getCommercialDistrictSummary(baseLat, baseLng, radiusM);

  // 모든 카테고리를 포함하도록 맵핑
  const allCodes = Object.keys(INDUSTRY_CATEGORY_META) as IndustryCategoryCode[];
  const breakdownMap = new Map(summary.categoryBreakdown.map((c) => [c.code, c]));

  const distribution: IndustryDistributionItem[] = allCodes
    .map((code) => {
      const found = breakdownMap.get(code);
      return {
        code,
        count: found ? found.count : 0,
        ratio: found ? found.ratio : 0,
      };
    })
    .sort((a, b) => b.count - a.count);

  const response: CommercialDistrictResponse = {
    lat: baseLat,
    lng: baseLng,
    radiusM,
    totalStoreCount: summary.totalStoreCount,
    distribution,
    activityLevel: summary.totalStoreCount > 0 ? "안정" : ("알수없음" as CommercialActivityLevel),
    meta: makeDataSourceMeta(
      "SDSC_STORE",
      summary.governance.referenceDate,
      {
        limitation: summary.governance.limitation,
      }
    ),
  };

  return NextResponse.json(response);
}

// 단지·위치마다 결과가 같고 자주 바뀌지 않는 공개 자료라서, 주소(쿼리)별로 Vercel CDN에 저장해 서버 함수 실행을 줄인다.
export async function GET(request: NextRequest) {
  const response = await handleGet(request);
  if (response.status === 200 && !response.headers.has("Cache-Control")) {
    response.headers.set("Cache-Control", "public, max-age=600, s-maxage=21600, stale-while-revalidate=86400");
  }
  return response;
}
