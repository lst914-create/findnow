import { NextRequest, NextResponse } from "next/server";
import { RegionalCategory } from "@/lib/regionalApi";
import { getRegionalPlacesWithR2Sync } from "@/lib/regionalR2Sync";
import { distanceMeters } from "@/lib/regionalNearby";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const region = searchParams.get("region") || "서울 강남구";
  const categoryParam = searchParams.get("category") || "all";
  const keyword = searchParams.get("keyword") || "";
  const forceRefresh = searchParams.get("refresh") === "1";
  const page = parseInt(searchParams.get("page") || "1", 10);
  const perPage = Math.min(120, parseInt(searchParams.get("perPage") || "24", 10));
  // near=위도,경도: 그 위치에서 가까운 순으로 정렬한 뒤 잘라 보낸다
  const [nearLat, nearLng] = (searchParams.get("near") || "").split(",").map(Number);
  const near = nearLat > 0 && nearLng > 0 ? { lat: nearLat, lng: nearLng } : null;

  const category = (
    ["tourist", "facility", "special", "food"].includes(categoryParam)
      ? categoryParam
      : "all"
  ) as RegionalCategory | "all";

  try {
    let places = await getRegionalPlacesWithR2Sync(region, category, keyword, forceRefresh);
    if (near) {
      places = places
        .map((p) => ({ p, d: p.lat > 0 && p.lng > 0 ? distanceMeters(near, p) : Infinity }))
        .sort((a, b) => a.d - b.d)
        .map(({ p }) => p);
    }

    // 카테고리별 통계 계산
    const stats = {
      touristCount: places.filter((p) => p.category === "tourist").length,
      facilityCount: places.filter((p) => p.category === "facility").length,
      specialCount: places.filter((p) => p.category === "special").length,
      foodCount: places.filter((p) => p.category === "food").length,
    };

    const startIndex = (page - 1) * perPage;
    const paginated = places.slice(startIndex, startIndex + perPage);

    return NextResponse.json({
      success: true,
      totalCount: places.length,
      page,
      perPage,
      region,
      category,
      stats,
      places: paginated,
    });
  } catch (error: any) {
    console.error("[API /api/regional] Error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to fetch regional places" },
      { status: 500 }
    );
  }
}
