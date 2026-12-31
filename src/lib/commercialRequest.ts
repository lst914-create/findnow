import { NextRequest, NextResponse } from "next/server";
import { APARTMENTS_DATA } from "@/lib/apartments";
import { fetchNearbyStores, type NearbyStores } from "@/lib/commercialApi";

/** 상권 API 공통: 단지(aptId)나 좌표로 주변 점포를 찾는다. 결과는 CDN에 저장하고, 실패는 저장하지 않는다. */
export async function respondNearbyStores(req: NextRequest, build: (found: NearbyStores, at: { lat: number; lng: number; radiusM: number }) => object) {
  const q = req.nextUrl.searchParams;
  const aptId = q.get("aptId");
  const apt = aptId ? APARTMENTS_DATA.find((a) => a.id === aptId) : null;
  if (aptId && !apt) return NextResponse.json({ error: "apt not found" }, { status: 404 });
  const lat = apt?.lat || Number(q.get("lat")), lng = apt?.lng || Number(q.get("lng"));
  if (!lat || !lng) return NextResponse.json({ error: "lat/lng required" }, { status: 400 });
  const radiusM = Math.min(3000, Math.max(100, Number(q.get("radius")) || 500));
  const found = await fetchNearbyStores(lat, lng, radiusM);
  if (!found) return NextResponse.json({ error: "상가 정보를 불러오지 못했습니다." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  return NextResponse.json(build(found, { lat, lng, radiusM }), { headers: { "Cache-Control": "public, max-age=600, s-maxage=21600, stale-while-revalidate=86400" } });
}
