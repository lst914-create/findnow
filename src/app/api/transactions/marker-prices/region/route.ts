import { NextRequest, NextResponse } from "next/server";
import masterApartments from "@/lib/apartments-master.json";
import apartmentOverrides from "@/lib/apartment-overrides.json";
import { APARTMENTS_DATA, getCanonicalApartmentId } from "@/lib/apartments";
import { resolveLawdCode, type MarkerPrices } from "@/lib/markerPriceLogic";
import { getR2MarkerPriceIndex } from "@/lib/r2TransactionArchive";
import { transactionSites } from "@/lib/transactionSites";

export const dynamic = "force-dynamic";

/**
 * GET /api/transactions/marker-prices/region?r=경기 남양주시
 *
 * 한 지역(시·군·구) 단지 전체의 60개월 대표 실거래가를 미리 계산된 R2 지역 인덱스에서 꺼내 돌려준다.
 * 주소가 지역 이름만으로 정해져 Vercel CDN에 캐시되므로, 같은 지역을 보는 다른 방문자 요청은
 * 서버 함수를 실행하지 않는다. 인덱스가 없거나 오래된 단지는 missing으로 알려 주고,
 * 그 단지만 기존 POST(/api/transactions/marker-prices)로 따로 계산한다.
 */
const master = new Map([...(masterApartments as Record<string, unknown>[]), ...(apartmentOverrides as Record<string, unknown>[]), ...transactionSites].map((a) => [String(a.id), a as Record<string, unknown>]));
const INDEX_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export async function GET(request: NextRequest) {
  const region = (request.nextUrl.searchParams.get("r") || "").trim();
  const members = region ? APARTMENTS_DATA.filter((apt) => apt.region === region) : [];
  if (!members.length) return NextResponse.json({ error: "지역을 찾을 수 없습니다." }, { status: 404 });

  const rows = members.flatMap((apt) => {
    const row = master.get(getCanonicalApartmentId(apt.id));
    return row ? [{ id: apt.id, masterId: String(row.id), lawd: resolveLawdCode(row) }] : [];
  });
  const codes = [...new Set(rows.map((r) => r.lawd).filter(Boolean))];
  const indexes = new Map(await Promise.all(codes.map(async (code) => [code, await getR2MarkerPriceIndex(code).catch(() => null)] as const)));

  const prices: Record<string, MarkerPrices | null> = {};
  const missing: string[] = [];
  for (const row of rows) {
    const index = indexes.get(row.lawd);
    const fresh = index?.complete && Date.now() - Date.parse(index.generatedAt) < INDEX_MAX_AGE_MS;
    const value = fresh ? index.prices[row.masterId] : undefined;
    if (value === undefined) missing.push(row.id);
    else prices[row.id] = value as MarkerPrices | null;
  }
  // 인덱스는 하루 한 번(새벽) 갱신된다: CDN에 6시간 보관, 이후 하루까지는 옛 값을 주면서 뒤에서 갱신.
  // 인덱스가 아직 없는 지역은 곧 만들어질 수 있으므로 10분만 보관한다.
  const cache = Object.keys(prices).length
    ? "public, max-age=600, s-maxage=21600, stale-while-revalidate=86400"
    : "public, max-age=60, s-maxage=600";
  return NextResponse.json({ region, prices, missing, generatedAt: new Date().toISOString() }, {
    headers: { "Cache-Control": cache },
  });
}
