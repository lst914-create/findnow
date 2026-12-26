import { NextRequest, NextResponse } from "next/server";
import { APARTMENTS_DATA, getCanonicalApartmentId } from "@/lib/apartments";
import { getBusRoutes } from "@/lib/tagoBus";

export const maxDuration = 60;

/** 단지 주변 500m 정류소를 지나는 버스. 하루 호출량이 정해진 API라 아무 좌표나 받지 않고 단지 번호만 받는다. */
export async function GET(request: NextRequest) {
  const id = getCanonicalApartmentId(request.nextUrl.searchParams.get("aptId") || "");
  const apt = APARTMENTS_DATA.find((a) => a.id === id);
  if (!apt?.lat || !apt?.lng) return NextResponse.json({ error: "단지를 찾을 수 없습니다" }, { status: 404 });
  try {
    const routes = await getBusRoutes(Number(apt.lat), Number(apt.lng));
    return NextResponse.json(routes, {
      headers: { "Cache-Control": routes.complete ? "public, max-age=3600, s-maxage=604800, stale-while-revalidate=604800" : "no-store" },
    });
  } catch (error) {
    console.error("[bus-routes]", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "버스 정보를 불러오지 못했습니다" }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
