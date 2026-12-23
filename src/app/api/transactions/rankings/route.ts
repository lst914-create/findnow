import { NextRequest, NextResponse } from "next/server";
import { getR2JsonObject } from "@/lib/r2TransactionArchive";
import { mergeRankingScopes, normalizeDistrictScope, RANKINGS_KEY, type RankingPeriod, type RankingSlice, type TradeRankings } from "@/lib/tradeRankings";

export const dynamic = "force-dynamic";

/**
 * GET /api/transactions/rankings?scope=서울 강남구
 * 매일 실거래 수집 뒤 만들어 두는 순위 파일에서 한 지역(전국·시도·시군구)만 잘라 돌려준다.
 * 주소가 지역별로 달라 CDN에 지역마다 1시간 보관되고, 하루까지는 옛 값을 주며 뒤에서 갱신한다.
 */
let memory: { at: number; data: TradeRankings | null } | null = null;

async function load(): Promise<TradeRankings | null> {
  if (memory && Date.now() - memory.at < 10 * 60 * 1000) return memory.data;
  const raw = await getR2JsonObject<TradeRankings | null>(RANKINGS_KEY, null).catch(() => null);
  const data = raw ? normalize(raw) : null;
  memory = { at: Date.now(), data };
  return data;
}

/** "경기 고양시 덕양구"와 "경기 고양덕양구"처럼 이름만 다른 같은 구를 하나로 합친다 */
function normalize(data: TradeRankings): TradeRankings {
  const periods = {} as TradeRankings["periods"];
  for (const period of Object.keys(data.periods) as RankingPeriod[]) {
    const merged: TradeRankings["periods"][RankingPeriod] = {};
    for (const [scope, value] of Object.entries(data.periods[period])) {
      const key = normalizeDistrictScope(scope);
      merged[key] = merged[key] ? mergeRankingScopes(merged[key], value) : value;
    }
    periods[period] = merged;
  }
  return { ...data, periods };
}

export async function GET(request: NextRequest) {
  const data = await load();
  if (!data) {
    return NextResponse.json({ error: "실거래 순위를 아직 만들지 않았습니다." }, { status: 404, headers: { "Cache-Control": "public, max-age=60, s-maxage=300" } });
  }
  const scope = normalizeDistrictScope((request.nextUrl.searchParams.get("scope") || "전국").trim());
  const scopes = [...new Set(Object.values(data.periods).flatMap((p) => Object.keys(p)))].sort((a, b) => a.localeCompare(b, "ko"));
  const periods = Object.fromEntries(
    (Object.keys(data.periods) as RankingPeriod[]).map((p) => [p, data.periods[p][scope] ?? null]),
  ) as RankingSlice["periods"];
  const body: RankingSlice = { generatedAt: data.generatedAt, today: data.today, latestDealDate: data.latestDealDate, oneDayBasis: data.oneDayBasis || "contract", reportedDay: data.reportedDay, scope, scopes, periods };
  return NextResponse.json(body, { headers: { "Cache-Control": "public, max-age=600, s-maxage=3600, stale-while-revalidate=86400" } });
}
