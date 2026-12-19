import { NextRequest, NextResponse } from "next/server";
import { publishNewsDigest } from "@/lib/realEstateNews";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * GET /api/cron/news-digest
 * 매일 오전 7시(KST) 부동산 뉴스 5건을 골라 R2에 저장합니다. (/news 페이지용)
 * ?force=1 이면 오늘 것이 이미 있어도 다시 만듭니다.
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
    const digest = await publishNewsDigest({ force: request.nextUrl.searchParams.get("force") === "1" });
    return NextResponse.json({
      success: true,
      date: digest.date,
      count: digest.items.length,
      titles: digest.items.map((item) => item.title),
    });
  } catch (error: unknown) {
    console.error("[Cron news-digest] Error:", error);
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : "뉴스 수집 실패" },
      { status: 500 },
    );
  }
}
