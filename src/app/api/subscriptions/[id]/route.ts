import {computeStatusAndDDay} from "@/lib/applyhome";
import { NextRequest, NextResponse } from "next/server";
import {
  officialNotices,

} from "@/lib/subscriptionIndex";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  try {
    const allNotices = await officialNotices();
    const notice = allNotices.find((n) => n.id === id);

    if (!notice) {
      return NextResponse.json(
        { success: false, error: `공고번호 ${id}를 찾을 수 없습니다.` },
        { status: 404 }
      );
    }

    // 주택형 모델 및 분양가 목록 조회
    const models = notice.models||[];

    let minPrice = Infinity;
    let maxPrice = 0;
    for (const m of models) {
      if (m.topPriceManwon > 0) {
        if (m.topPriceManwon < minPrice) minPrice = m.topPriceManwon;
        if (m.topPriceManwon > maxPrice) maxPrice = m.topPriceManwon;
      }
    }

    const detail = {
      ...notice,...computeStatusAndDDay(notice.receptStartDate,notice.receptEndDate,notice.winnerAnnounceDate),
      models,
      minPriceManwon: minPrice !== Infinity ? minPrice : notice.minPriceManwon,
      maxPriceManwon: maxPrice > 0 ? maxPrice : notice.maxPriceManwon,
    };

    return NextResponse.json({
      success: true,
      data: detail,
    });
  } catch (error: any) {
    console.error(`[API /api/subscriptions/${id}] Error:`, error);
    return NextResponse.json(
      { success: false, error: "공고 조회 실패" },
      { status: 500 }
    );
  }
}
