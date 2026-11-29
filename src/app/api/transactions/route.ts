import { NextRequest, NextResponse } from "next/server";
import { getCachedTransactionsFromStore } from "@/lib/transactionStore";
import masterApartments from "@/lib/apartments-master.json";

export const dynamic = "force-dynamic";

/**
 * GET /api/transactions?aptId=kapt-xxx
 *
 * [단일 원칙] 상세페이지는 오직 Supabase에 쌓여있는 실거래 데이터만 즉시 조회하여 반환합니다.
 * 국토부 실시간 API 직접 호출은 전면 차단되며, 오직 밤 12시 정기 배치에서만 API가 동기화됩니다.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const aptId = searchParams.get("aptId") || searchParams.get("id") || "";
  const aptName = searchParams.get("aptName") || "";
  const district = searchParams.get("district") || "";

  let targetId = aptId;
  if (!targetId && aptName) {
    const found = (masterApartments as any[]).find(
      (a) => a.name === aptName && (!district || a.district === district)
    );
    if (found) targetId = found.id;
  }

  if (!targetId) {
    return NextResponse.json({ trades: [], rents: [] });
  }

  // Supabase Storage에 축적된 데이터 즉시 조회
  const cached = await getCachedTransactionsFromStore(targetId);
  if (cached && (cached.payload.trades?.length > 0 || cached.payload.rents?.length > 0)) {
    return NextResponse.json(
      { trades: cached.payload.trades, rents: cached.payload.rents },
      {
        headers: {
          "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400",
        },
      }
    );
  }

  // Supabase에 데이터가 아직 없는 단지: 실시간 API를 무리하게 호출하지 않고 빈 배열 반환
  return NextResponse.json({ trades: [], rents: [] });
}
