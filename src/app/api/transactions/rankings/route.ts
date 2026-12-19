import { NextResponse } from "next/server";
import { getR2JsonObject } from "@/lib/r2TransactionArchive";
import { RANKINGS_KEY, type TradeRankings } from "@/lib/tradeRankings";

export const dynamic = "force-dynamic";

/**
 * GET /api/transactions/rankings
 * 매일 실거래 수집 뒤 만들어 두는 신고가·거래량·최고가 TOP10 파일을 그대로 돌려준다.
 * 하루 한 번 바뀌므로 CDN에 1시간 보관하고, 하루까지는 옛 값을 주며 뒤에서 갱신한다.
 */
export async function GET() {
  const data = await getR2JsonObject<TradeRankings | null>(RANKINGS_KEY, null).catch(() => null);
  if (!data) {
    return NextResponse.json({ error: "실거래 순위를 아직 만들지 않았습니다." }, { status: 404, headers: { "Cache-Control": "public, max-age=60, s-maxage=300" } });
  }
  return NextResponse.json(data, { headers: { "Cache-Control": "public, max-age=600, s-maxage=3600, stale-while-revalidate=86400" } });
}
