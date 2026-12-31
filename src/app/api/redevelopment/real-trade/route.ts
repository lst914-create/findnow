import { NextRequest, NextResponse } from "next/server";
import {
  publicRedevelopmentApi,
  getLawdCodeFromAddress,
  extractDongFromAddress,
  extractJibunFromAddress,
} from "@/lib/publicRedevelopmentApi";
import { REDEVELOPMENT_DATA } from "@/lib/redevelopment";
import { selectZoneTrades } from "@/lib/zoneTrades";

/**
 * 국토교통부 실거래가 공개시스템 연동 API (구역 법정동·지번 기준)
 *
 * Query Params:
 * - zoneId: 구역 ID (예: jangwi-14) — 없으면 address + zoneName으로 조회
 * - houseType: '다세대' | '단독' | '아파트' | 'all'
 * - months: 조회 개월수 (기본 12개월)
 *
 * 원칙
 * - 구역과 같은 법정동 거래만 돌려준다. 같은 동 거래를 못 찾으면 빈 목록을 준다
 *   (예전처럼 시군구 전체 거래로 넘어가지 않는다).
 * - 아파트 재건축 구역(은마·시범·잠실주공5단지 등)은 그 단지의 아파트 매매만 보여준다.
 *   단지는 구역 지번과 같은 지번, 또는 구역 이름의 단지명(예: '미도', '주공5')으로 찾는다.
 * - 재개발(빌라·단독) 구역은 같은 동의 연립·다세대·단독·다가구 거래를 주고, 구역 지번과 같은 거래를 표시한다.
 */

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const zoneId = searchParams.get("zoneId");
  let lawdCd = searchParams.get("lawdCd");
  const houseType = searchParams.get("houseType") || "all";
  const months = Math.min(Math.max(parseInt(searchParams.get("months") || "12", 10) || 12, 1), 24);
  const dongParam = searchParams.get("dong");

  // 상세 자료가 없는 원장 구역은 zoneId 대신 주소(시도 시군구 법정동 지번)로 조회한다.
  let zoneName = searchParams.get("zoneName") || "";
  let address = searchParams.get("address") || "";
  let zoneType = "";

  if (zoneId) {
    const zone = REDEVELOPMENT_DATA.find((z) => z.id === zoneId);
    if (zone) {
      zoneName = zone.name;
      address = zone.address;
      zoneType = zone.type || "";
      if (!lawdCd) lawdCd = getLawdCodeFromAddress(zone.address);
    }
  }

  const targetDong = dongParam || extractDongFromAddress(address, zoneName);
  const targetJibun = extractJibunFromAddress(address);
  if (!lawdCd && address) lawdCd = getLawdCodeFromAddress(address);

  const empty = (extra: Record<string, unknown> = {}) =>
    NextResponse.json({ success: true, zoneId, zoneName, dong: targetDong, isFilteredByDong: true, lawdCode: lawdCd || null, totalCount: 0, trades: [], ...extra });

  // 시군구나 법정동을 모르면 엉뚱한 지역 거래를 보여주지 않는다.
  if (!lawdCd || !targetDong) return empty({ isFilteredByDong: false });

  try {
    const { mode, trades } = await selectZoneTrades(publicRedevelopmentApi, { zoneName, zoneType, lawdCode: lawdCd, dong: targetDong, jibun: targetJibun, address, houseType, months });
    return NextResponse.json({
      success: true,
      source: mode === "apartment" ? "국토교통부 아파트 매매 실거래가 (공공데이터포털)" : "국토교통부 실거래가 공개시스템 (공공데이터포털)",
      zoneId,
      zoneName,
      dong: targetDong,
      isFilteredByDong: true,
      mode,
      lawdCode: lawdCd,
      isLiveApi: !publicRedevelopmentApi.isMockMode,
      totalCount: trades.length,
      trades,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: "실거래가 API 조회 실패", detail: message }, { status: 500 });
  }
}
