import { NextRequest, NextResponse } from "next/server";
import { publishMarketSentiment } from "@/lib/marketSentiment";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * GET /api/cron/market-sentiment
 * 매일 오후 5시(KST) 한국부동산원 주간 매매·전세 수급동향을 받아 R2에 저장합니다.
 * 발표는 매주 목요일이지만 연휴로 늦어지거나 한 번 실패해도 다음 날 채워지도록 매일 확인합니다.
 * ?full=1 이면 2012년부터 전부 다시 받습니다.
 */
export async function GET(request: NextRequest) {
  const authHeader = request.headers.get("authorization");
  if (process.env.CRON_SECRET && authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    const isVercelCron = request.headers.get("user-agent")?.includes("vercel-cron");
    if (!isVercelCron) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  try {
    const data = await publishMarketSentiment({ full: request.nextUrl.searchParams.get("full") === "1" });
    return NextResponse.json({
      success: true,
      weeks: data.weekIds.length,
      latest: data.dates.at(-1),
      regions: data.regions.length,
    });
  } catch (error: unknown) {
    console.error("[Cron market-sentiment] Error:", error);
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : "수급동향 수집 실패" },
      { status: 500 },
    );
  }
}
