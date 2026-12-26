import { NextRequest, NextResponse } from "next/server";
import { APARTMENTS_DATA } from "@/lib/apartments";
import { nearbyDevelopment } from "@/lib/developmentNearby";

/** GET /api/development?aptId= : 단지 반경 1.5km의 철도·도로·건설 계획. 단지마다 결과가 같아 CDN에 하루 보관한다. */
export async function GET(request: NextRequest) {
  const aptId = request.nextUrl.searchParams.get("aptId") || "";
  const apt = APARTMENTS_DATA.find((a) => a.id === aptId);
  if (!apt) return NextResponse.json({ error: "단지를 찾을 수 없습니다." }, { status: 404 });
  const lat = Number(apt.lat), lng = Number(apt.lng);
  if (!lat || !lng) return NextResponse.json({ error: "단지 위치를 알 수 없습니다." }, { status: 404 });
  try {
    return NextResponse.json(await nearbyDevelopment(lat, lng, aptId), { headers: { "Cache-Control": "public, max-age=600, s-maxage=86400, stale-while-revalidate=86400" } });
  } catch {
    return NextResponse.json({ error: "개발 계획을 불러오지 못했습니다." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
