import { NextResponse } from "next/server";
import { packPrice } from "@/lib/mapCatalogCodec";
import type { MarkerPrices } from "@/lib/markerPriceLogic";
import { getR2MarkerPriceIndex } from "@/lib/r2TransactionArchive";

export const dynamic = "force-dynamic";
const INDEX_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * GET /api/map/prices/11680 → 그 시·군·구 단지들의 대표 실거래가.
 * 매일 만들어 두는 가격 색인 파일 하나만 읽는다. 단지 목록(50MB)을 불러오지 않아 처음 실행될 때도 빠르다.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!/^\d{5}$/.test(code)) return NextResponse.json({ error: "지역 코드가 올바르지 않습니다." }, { status: 400 });
  try {
    const index = await getR2MarkerPriceIndex(code);
    const fresh = index?.complete && Date.now() - Date.parse(index.generatedAt) < INDEX_MAX_AGE_MS;
    if (!fresh) return NextResponse.json([], { headers: { "Cache-Control": "public, max-age=60, s-maxage=600" } });
    // 색인은 하루 한 번(새벽) 바뀐다: CDN에 6시간 두고, 그 뒤 이틀까지는 옛 값을 바로 주면서 뒤에서 새로 받는다.
    return NextResponse.json(Object.entries(index.prices).map(([id, price]) => packPrice(id, price as MarkerPrices | null)), {
      headers: { "Cache-Control": "public, max-age=600, s-maxage=21600, stale-while-revalidate=172800" },
    });
  } catch (error) {
    console.error("[API /api/map/prices] R2 lookup failed:", error);
    return NextResponse.json({ error: "실거래 가격을 불러오지 못했습니다." }, { status: 500 });
  }
}
