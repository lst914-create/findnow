import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * GET /api/regional/found-items?region=서울 성동구
 *
 * 경찰청 습득물 정보(공공데이터포털 "경찰청_습득물 정보 조회 서비스")로 최근 2주 우리 동네 습득물을 보여준다.
 * 시·도 코드로 조회한 뒤 보관 장소(경찰서·지구대 이름)에 시·군·구 이름이 들어간 것만 남긴다.
 * 서비스키가 이 API에 아직 승인되지 않았으면 { available: false } 를 돌려주고, 화면은 LOST112 안내만 보여준다.
 * 응답은 CDN에 1시간 보관한다 (사이트 서버 CPU를 아끼기 위해).
 */
const API = "https://apis.data.go.kr/1320000/LosfundInfoInqireService/getLosfundInfoAccToClAreaPd";

// LOST112 습득 지역 코드 (시·도). 승인 후 실제 응답으로 한 번 더 확인할 것.
const AREA_CODES: Record<string, string> = {
  서울: "LCA000", 강원: "LCH000", 경기: "LCI000", 경남: "LCJ000", 경북: "LCK000", 광주: "LCQ000",
  대구: "LCR000", 대전: "LCS000", 부산: "LCT000", 울산: "LCU000", 인천: "LCV000", 전남: "LCL000",
  전북: "LCM000", 충남: "LCN000", 충북: "LCO000", 제주: "LCP000", 세종: "LCW000",
};

export type FoundItem = { id: string; name: string; category: string; foundDate: string; place: string; image?: string };

const ymd = (d: Date) => new Date(d.getTime() + 9 * 3600_000).toISOString().slice(0, 10).replaceAll("-", "");
const tag = (xml: string, name: string) => xml.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`))?.[1]?.trim() || "";
const cache = (seconds: number) => ({ "Cache-Control": `public, max-age=300, s-maxage=${seconds}, stale-while-revalidate=86400` });

export async function GET(request: NextRequest) {
  const region = (request.nextUrl.searchParams.get("region") || "").trim();
  const [sido, ...rest] = region.split(/\s+/);
  const area = AREA_CODES[sido];
  const key = process.env.DATA_GO_KR_API_KEY || process.env.NEXT_PUBLIC_DATA_GO_KR_API_KEY;
  if (!area || !key) return NextResponse.json({ available: false, items: [] }, { headers: cache(3600) });

  // "성동구" → "성동", "남양주시" → "남양주", "수원영통구" → "수원" (경찰서 이름 기준)
  const district = rest.join("").replace("전체", "").replace(/(특별자치시|시|군|구)$/, "").replace(/^(수원|성남|고양|용인|안양|부천|안산|화성|청주|천안|전주|포항|창원)\S*/, "$1");
  const now = new Date();
  const params = new URLSearchParams({
    START_YMD: ymd(new Date(now.getTime() - 14 * 86400_000)), END_YMD: ymd(now), N_FD_LCT_CD: area, pageNo: "1", numOfRows: "300",
  });
  try {
    const res = await fetch(`${API}?serviceKey=${encodeURIComponent(key)}&${params}`, { cache: "no-store" });
    const xml = await res.text();
    if (/SERVICE_KEY_IS_NOT_REGISTERED|SERVICE ACCESS DENIED|returnReasonCode>(20|30|31)</.test(xml)) {
      return NextResponse.json({ available: false, reason: "key", items: [] }, { headers: cache(3600) });
    }
    const items: FoundItem[] = (xml.match(/<item>[\s\S]*?<\/item>/g) || []).map((x) => ({
      id: `${tag(x, "atcId")}-${tag(x, "fdSn")}`,
      name: tag(x, "fdPrdtNm") || tag(x, "fdSbjt"),
      category: tag(x, "prdtClNm"),
      foundDate: tag(x, "fdYmd"),
      place: tag(x, "depPlace"),
      image: tag(x, "fdFilePathImg") && !/img02_no_img/.test(tag(x, "fdFilePathImg")) ? tag(x, "fdFilePathImg") : undefined,
    })).filter((it) => it.name);
    const local = district ? items.filter((it) => it.place.replace(/\s/g, "").includes(district)) : items;
    return NextResponse.json({ available: true, district: district || sido, total: items.length, items: local.slice(0, 12) }, { headers: cache(3600) });
  } catch {
    return NextResponse.json({ available: false, reason: "error", items: [] }, { headers: cache(300) });
  }
}
