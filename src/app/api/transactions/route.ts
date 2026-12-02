import { NextRequest, NextResponse } from "next/server";
import { getCachedTransactionsFromStore } from "@/lib/transactionStore";
import { getApartmentTransactionsFromDatabase } from "@/lib/transactionDatabase";
import masterApartments from "@/lib/apartments-master.json";

export const dynamic = "force-dynamic";

/**
 * GET /api/transactions?aptId=kapt-xxx
 *
 * Supabase transactions 테이블을 기준으로 조회하고, 테이블 연결 전에는 Storage 캐시를 호환 경로로 사용합니다.
 * 국토부 실시간 API 직접 호출은 전면 차단되며, 오직 밤 12시 정기 배치에서만 API가 동기화됩니다.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const aptId = searchParams.get("aptId") || searchParams.get("id") || "";
  const aptName = searchParams.get("aptName") || "";
  const district = searchParams.get("district") || "";

  let targetId = aptId;
  let targetApartment = (masterApartments as any[]).find((a) => a.id === targetId);
  if (!targetId && aptName) {
    const found = (masterApartments as any[]).find(
      (a) => a.name === aptName && (!district || a.district === district)
    );
    if (found) {
      targetId = found.id;
      targetApartment = found;
    }
  }

  if (!targetId) {
    return NextResponse.json({ trades: [], rents: [] });
  }

  const fromDatabase = await getApartmentTransactionsFromDatabase(targetId, 60, targetApartment);
  if (fromDatabase.ok && fromDatabase.coverageComplete) {
    return NextResponse.json({ trades: fromDatabase.trades, rents: fromDatabase.rents }, {
      headers: { "Cache-Control": "public, max-age=60, stale-while-revalidate=300" },
    });
  }

  // 마이그레이션 전 호환 경로
  const cached = await getCachedTransactionsFromStore(targetId);
  if (cached && (cached.payload.trades?.length > 0 || cached.payload.rents?.length > 0)) {
    return NextResponse.json(
      { trades: cached.payload.trades, rents: cached.payload.rents },
      {
        headers: {
          "Cache-Control": "public, max-age=300, stale-while-revalidate=600",
        },
      }
    );
  }

  // Supabase에 데이터가 아직 없는 단지: 실시간 API를 무리하게 호출하지 않고 빈 배열 반환
  return NextResponse.json({ trades: [], rents: [] });
}
