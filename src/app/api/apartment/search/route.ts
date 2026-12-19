import { NextRequest, NextResponse } from "next/server";
import { APARTMENTS_DATA } from "@/lib/apartments";

/**
 * GET /api/apartment/search?q=유보라&region=경기 남양주시
 * 단지 이름(공백 무시)으로 아파트를 찾는다. region을 주면 그 시·도/시·군·구 안에서만 찾는다.
 * 파트너 매물 등록처럼 '어느 단지인지' 고르게 할 때 쓴다.
 */
const plain = (v: string) => v.replace(/\s+/g, "").toLocaleLowerCase("ko-KR");

export async function GET(request: NextRequest) {
  const q = plain((request.nextUrl.searchParams.get("q") || "").slice(0, 40));
  const region = plain((request.nextUrl.searchParams.get("region") || "").slice(0, 40));
  if (q.length < 2) return NextResponse.json({ items: [] });
  const items = APARTMENTS_DATA
    .filter((a) => plain(a.name).includes(q) && (!region || plain(a.region).startsWith(region)))
    .sort((a, b) => Number(plain(b.name).startsWith(q)) - Number(plain(a.name).startsWith(q)) || a.name.length - b.name.length)
    .slice(0, 20)
    .map((a) => ({ id: a.id, name: a.name, region: a.region, district: a.district }));
  return NextResponse.json({ items }, { headers: { "Cache-Control": "public, max-age=600, s-maxage=86400, stale-while-revalidate=86400" } });
}
