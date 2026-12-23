import { NextResponse } from "next/server";
import { getNewsPageData } from "@/lib/realEstateNews";

export const dynamic = "force-dynamic";

/**
 * GET /api/news/today
 * 홈 왼쪽 패널용: 오늘의 부동산 뉴스 다이제스트에서 헤드라인만 가볍게 돌려준다.
 */
export async function GET() {
  const { digest } = await getNewsPageData().catch(() => ({ digest: null }));
  const items = (digest?.items || []).slice(0, 6).map(({ title, source, url, publishedAt }) => ({ title, source, url, publishedAt }));
  return NextResponse.json(
    { date: digest?.date || null, items },
    { headers: { "Cache-Control": "public, max-age=600, s-maxage=1800, stale-while-revalidate=86400" } },
  );
}
