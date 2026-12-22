import { NextRequest, NextResponse } from "next/server";
import {
  publicRedevelopmentApi,
  getLawdCodeFromAddress,
  extractDongFromAddress,
  extractJibunFromAddress,
  type RealTradeRecord,
} from "@/lib/publicRedevelopmentApi";
import { REDEVELOPMENT_DATA } from "@/lib/redevelopment";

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

/** 아파트 재건축으로 볼 만한 구역 이름 */
const APT_ZONE_HINT = /아파트|주공|단지|맨션|시범|은마|미도|현대|삼익|우방|한양|특별계획/;
/** 단지명 비교에서 빼는 말 (사업 유형·완공 후 브랜드 이름 등) */
const NAME_STOPWORDS = /^(재건축|재개발|구역|특별계획구역|특별계획|신속통합기획|일대|일원|정비|정비구역|사업|아파트|단지|주구|디에이치|클래스트|래미안|자이|힐스테이트|푸르지오|아이파크|더샵|롯데캐슬|써밋|르엘|오티에르|드파인|아크로|프레스티지|그란츠|공공재개발|모아타운)$/;

/** "현대8차(성수현대)" → "현대8", "주공아파트 5단지" → "주공5" */
function normalizeAptName(name: string): string {
  return name
    .replace(/\([^)]*\)/g, "")
    .replace(/아파트|단지|맨션|\s+/g, "")
    .replace(/(\d+)차/g, "$1");
}

/** 구역 이름에서 단지명 후보를 뽑는다. 예: "대치미도 재건축" → ["미도"], "잠실주공5단지" → ["주공5"] */
function zoneAptTokens(zoneName: string, dong: string): string[] {
  const dongBase = dong.replace(/동\d*가?$|읍$|면$|리$/, "");
  const words = zoneName.replace(/[()·,~]/g, " ").split(/\s+/).filter(Boolean);
  const tokens = new Set<string>();
  for (const raw of words) {
    let word = raw.replace(/[^가-힣\d]/g, "");
    if (!word || /^\d/.test(word) || NAME_STOPWORDS.test(word) || /구역|지구|블록/.test(word)) continue;
    if (dongBase && word.startsWith(dongBase) && word.length > dongBase.length) word = word.slice(dongBase.length);
    const token = normalizeAptName(word);
    // 동 이름 자체('대치', '여의도')는 단지명이 아니다
    if (token === dongBase || NAME_STOPWORDS.test(token)) continue;
    if ((token.match(/[가-힣]/g) || []).length >= 2) tokens.add(token);
  }
  return [...tokens];
}

const jibunMain = (jibun: string) => jibun.replace(/^산\s*/, "").split("-")[0];

/** 구역 지번과 같은 거래인지: 구역 지번에 부번이 있으면 완전히 같아야 하고, 없으면 본번이 같으면 된다 */
function sameJibun(tradeJibun: string | undefined, zoneJibun: string): boolean {
  if (!tradeJibun || !zoneJibun) return false;
  const t = tradeJibun.trim();
  if (zoneJibun.includes("-")) return t === zoneJibun;
  return jibunMain(t) === zoneJibun;
}

function sameDong(trade: RealTradeRecord, dong: string): boolean {
  return Boolean(dong && trade.dongName && trade.dongName.trim() === dong);
}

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

  const aptCandidate =
    houseType === "아파트" ||
    (houseType === "all" && (/재건축|신속통합기획/.test(zoneType) || APT_ZONE_HINT.test(zoneName)));

  try {
    // 1) 아파트 재건축 구역: 그 단지의 아파트 매매만
    if (aptCandidate) {
      const aptTrades = (await publicRedevelopmentApi.fetchAptTradeData(lawdCd, months)).filter((t) => sameDong(t, targetDong));
      const tokens = zoneAptTokens(zoneName, targetDong);
      const byName = (t: RealTradeRecord) => {
        if (!t.aptName || tokens.length === 0) return false;
        const name = normalizeAptName(t.aptName);
        // '현대1'이 '현대10'에, '현대'가 '신현대'에 붙지 않도록 앞뒤를 본다
        return tokens.some((token) => new RegExp(`(^|[^신])${token}${/\d$/.test(token) ? "(?!\\d)" : ""}`).test(name));
      };
      const zoneApts = aptTrades.filter((t) => sameJibun(t.jibun, targetJibun) || byName(t));
      if (zoneApts.length > 0 || houseType === "아파트" || APT_ZONE_HINT.test(zoneName)) {
        const trades = zoneApts
          .map((t) => ({ ...t, isZoneJibun: true }))
          .sort((a, b) => b.date.localeCompare(a.date));
        return NextResponse.json({
          success: true,
          source: "국토교통부 아파트 매매 실거래가 (공공데이터포털)",
          zoneId,
          zoneName,
          dong: targetDong,
          isFilteredByDong: true,
          mode: "apartment",
          lawdCode: lawdCd,
          isLiveApi: !publicRedevelopmentApi.isMockMode,
          totalCount: trades.length,
          trades,
        });
      }
      // 아파트 단지를 못 찾은 '재건축'(단독주택 재건축 등)은 아래 빌라·단독 거래로 본다.
    }

    // 2) 재개발(빌라·단독) 구역: 같은 동의 연립·다세대·단독·다가구
    const [villaTrades, singleTrades] = await Promise.all([
      houseType === "단독" ? Promise.resolve([]) : publicRedevelopmentApi.fetchVillaTradeData(lawdCd, months),
      houseType === "다세대" ? Promise.resolve([]) : publicRedevelopmentApi.fetchSingleHouseTradeData(lawdCd, months),
    ]);
    const trades = [...villaTrades, ...singleTrades]
      .filter((t) => sameDong(t, targetDong))
      .map((t) => ({ ...t, isZoneJibun: sameJibun(t.jibun, targetJibun) }))
      .sort((a, b) => b.date.localeCompare(a.date));

    return NextResponse.json({
      success: true,
      source: "국토교통부 실거래가 공개시스템 (공공데이터포털)",
      zoneId,
      zoneName,
      dong: targetDong,
      isFilteredByDong: true,
      mode: "house",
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
