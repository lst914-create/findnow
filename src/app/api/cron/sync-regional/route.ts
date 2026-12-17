import { NextRequest, NextResponse } from "next/server";
import { syncRecentModifiedTourPlaces } from "@/lib/regionalR2Sync";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * GET /api/cron/sync-regional
 * 한국관광공사 TourAPI 4.0(areaBasedSyncList2) 최신 수정분을 조회하여
 * R2 지역정보(여행지·랜드마크) 캐시를 증분 최신화합니다.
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
    const result = await syncRecentModifiedTourPlaces();
    return NextResponse.json({
      success: true,
      ...result,
      timestamp: new Date().toISOString(),
    });
  } catch (error: any) {
    console.error("[Cron sync-regional] Error:", error);
    return NextResponse.json(
      { success: false, error: error?.message || "지역정보 동기화 실패" },
      { status: 500 }
    );
  }
}
