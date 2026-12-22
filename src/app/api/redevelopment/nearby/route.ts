/**
 * GET /api/redevelopment/nearby
 *
 * 특정 아파트 단지(aptId) 또는 좌표 반경 내 정비사업 구역을 반환합니다.
 *
 * Query params:
 *   aptId?   - 단지 ID (우선)
 *   lat      - 위도 (aptId 없을 때)
 *   lng      - 경도 (aptId 없을 때)
 *   radius?  - 반경 미터 (기본 1000)
 */

import { NextRequest, NextResponse } from "next/server";
import { APARTMENTS_DATA } from "@/lib/apartments";
import { nearbyRenewalZones } from "@/lib/nearbyRenewalZones";
import { makeDataSourceMeta } from "@/types/dataSource";
import type {
  NearbyRedevelopmentZone,
  NearbyRedevelopmentResponse,
} from "@/types/redevelopmentNearby";

async function handleGet(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const aptId = searchParams.get("aptId");
  const radiusM = Number(searchParams.get("radius") ?? 1000);

  let baseLat: number;
  let baseLng: number;
  let aptName = "기준점";

  // 1. aptId로 기준 좌표 결정
  if (aptId) {
    const apt = APARTMENTS_DATA.find((a) => a.id === aptId);
    if (!apt) {
      return NextResponse.json({ error: "apt not found" }, { status: 404 });
    }
    baseLat = apt.lat ?? 0;
    baseLng = apt.lng ?? 0;
    aptName = apt.name;
  } else {
    baseLat = Number(searchParams.get("lat"));
    baseLng = Number(searchParams.get("lng"));
    if (!baseLat || !baseLng) {
      return NextResponse.json({ error: "lat/lng required" }, { status: 400 });
    }
  }

  // 2. 핵심 구역 + 재개발 지도에 게시된 전국 사업(고시 마커·공식 경계)
  const zones: NearbyRedevelopmentZone[] = await nearbyRenewalZones(baseLat, baseLng, Math.min(Math.max(radiusM || 1000, 100), 5000), aptId ?? undefined);

  const response: NearbyRedevelopmentResponse = {
    aptId: aptId ?? "",
    aptName,
    radiusM,
    zones,
    // The bundled master has no trustworthy publication timestamp; don't label
    // the request time as the source data's reference date.
    meta: makeDataSourceMeta("MOLIT_REDNV"),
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
