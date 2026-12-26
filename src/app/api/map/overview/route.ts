import { NextResponse } from "next/server";
import type { MapOverview } from "@/lib/mapCatalogCodec";
import { MAP_OVERVIEW_KEY } from "@/lib/mapOverview";
import type { MarkerPrices } from "@/lib/markerPriceLogic";
import { getR2JsonObject, getR2MarkerPriceIndex } from "@/lib/r2TransactionArchive";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** 매일 집계 때 만든 파일이 아직 없으면 지역 색인을 모아 그 자리에서 만든다. */
async function compose(): Promise<MapOverview> {
  const [{ APARTMENTS_DATA }, { MAP_REGIONS }, { buildMapOverview }] = await Promise.all([
    import("@/lib/apartments"), import("@/lib/mapCatalogServer"), import("@/lib/mapOverview"),
  ]);
  const codes = [...new Set(MAP_REGIONS.flatMap((r) => r.codes))];
  const prices: Record<string, unknown> = {};
  let next = 0;
  await Promise.all(Array.from({ length: 24 }, async () => {
    while (next < codes.length) Object.assign(prices, (await getR2MarkerPriceIndex(codes[next++]))?.prices);
  }));
  return buildMapOverview(APARTMENTS_DATA, (id) => prices[id] as MarkerPrices | null | undefined);
}

/** GET /api/map/overview → 지도를 넓게 볼 때 뜨는 전국 대표 단지와 가격 */
export async function GET() {
  try {
    const data = (await getR2JsonObject<MapOverview | null>(MAP_OVERVIEW_KEY, null)) || (await compose());
    return NextResponse.json(data, { headers: { "Cache-Control": "public, max-age=600, s-maxage=21600, stale-while-revalidate=172800" } });
  } catch (error) {
    console.error("[API /api/map/overview] failed:", error);
    return NextResponse.json({ error: "실거래 가격을 불러오지 못했습니다." }, { status: 500 });
  }
}
