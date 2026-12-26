import { NextRequest, NextResponse } from "next/server";
import { APARTMENTS_DATA, getCanonicalApartmentId, type Apartment } from "@/lib/apartments";

let byId: Map<string, Apartment> | null = null;

/** GET /api/apartment/by-ids?ids=a,b → 요청한 id별 단지 정보. 합쳐진 옛 id도 대표 단지로 찾아 준다. */
export async function GET(request: NextRequest) {
  const ids = (request.nextUrl.searchParams.get("ids") || "").split(",").map((v) => v.trim()).filter(Boolean).slice(0, 50);
  byId ??= new Map(APARTMENTS_DATA.map((a) => [a.id, a]));
  const items: Record<string, Apartment> = {};
  for (const id of ids) {
    const apt = byId.get(id) || byId.get(getCanonicalApartmentId(id));
    if (apt) items[id] = apt;
  }
  return NextResponse.json({ items }, { headers: { "Cache-Control": "public, max-age=600, s-maxage=86400, stale-while-revalidate=86400" } });
}
