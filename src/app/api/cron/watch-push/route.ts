import { revalidateTag } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { isCronRequest } from "@/lib/cronRequest";
import { sendDailyWatchPush } from "@/lib/watchPush";
import { WATCH_SALES_TAG } from "@/lib/watchlistServer";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** 매일 낮 12시 10분(KST). 거래 수집이 오전 10시 반쯤 끝나므로 그 뒤에 관심 단지의 새 거래를 알린다. */
export async function GET(request: NextRequest) {
  if (!isCronRequest(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const result = await sendDailyWatchPush();
    // 알림을 누르고 들어온 사람이 수집 전에 저장된 결과를 보지 않게 한다
    if (!("skipped" in result)) revalidateTag(WATCH_SALES_TAG, { expire: 0 });
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    console.error("[Cron watch-push]", error instanceof Error ? error.message : error);
    return NextResponse.json({ success: false, error: "알림을 보내지 못했습니다." }, { status: 500 });
  }
}
