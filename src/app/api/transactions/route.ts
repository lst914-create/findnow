import { NextRequest, NextResponse } from "next/server";
import { getApartmentTransactionsFromDatabase } from "@/lib/transactionDatabase";
import { loadTxTarget, siteMatcherOf } from "@/lib/txTarget";

export const dynamic = "force-dynamic";

/**
 * GET /api/transactions?aptId=kapt-xxx
 *
 * R2 압축 거래 아카이브만 조회합니다.
 * R2 적재본만 반환하며, 누락분은 가격없음으로 표시합니다.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const aptId = searchParams.get("aptId") || searchParams.get("id") || "";
  const aptName = searchParams.get("aptName") || "";
  const district = searchParams.get("district") || "";

  // 전국 단지 목록을 읽으면 쉬던 서버가 깨어날 때 몇 초가 걸리므로, 단지별 작은 파일로 먼저 찾는다
  const light = aptId ? await loadTxTarget(request.nextUrl.origin, aptId) : null;
  const target = light
    ? { id: String(light.apt.id), apt: light.apt, ids: light.ids, matchesSite: siteMatcherOf(light) }
    : (await import("@/lib/txTargetFull")).findFullTxTarget(aptId, aptName, district);
  if (!target) {
    return NextResponse.json({ trades: [], rents: [], rights: [] });
  }

  const fromDatabase = await getApartmentTransactionsFromDatabase(target.id, 60, target.apt, target.ids, target.matchesSite);
  // Coverage describes whether the ingest ledger is complete; it must not hide
  // real rows already present in the apartment archive.
  if (fromDatabase.ok) {
    return NextResponse.json({
      trades: fromDatabase.trades,
      rents: fromDatabase.rents,
      rights: fromDatabase.rights,
      coverageAvailable: fromDatabase.coverageAvailable,
      coverageComplete: fromDatabase.coverageComplete,
    }, {
      // 실거래 자료는 하루 한 번 쌓이므로 CDN에 30분 두고, 그 뒤 하루까지는 옛 값을 주면서 뒤에서 새로 받는다.
      headers: { "Cache-Control": "public, max-age=60, s-maxage=1800, stale-while-revalidate=86400" },
    });
  }

  // R2 조회가 불가능하거나 아직 적재되지 않은 단지는 가격을 비워 둡니다.
  return NextResponse.json({ trades: [], rents: [], rights: [], coverageAvailable: false, coverageComplete: false });
}
