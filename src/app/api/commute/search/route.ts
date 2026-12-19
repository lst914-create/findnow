import { NextRequest, NextResponse } from "next/server";
import { findCommuteApartments } from "@/lib/commuteSearch";

export const dynamic = "force-dynamic";

const num = (value: string | null, fallback: number, min: number, max: number) => {
  const n = Number(value);
  return Number.isFinite(n) && value !== null && value !== "" ? Math.min(max, Math.max(min, n)) : fallback;
};

// GET /api/commute/search?lat=&lng=&mode=sale&budget=60000&minutes=40&minPy=20&maxPy=40&hh=300&age=20
export async function GET(request: NextRequest) {
  const p = request.nextUrl.searchParams;
  const lat = Number(p.get("lat")), lng = Number(p.get("lng"));
  if (!(lat > 33 && lat < 39 && lng > 124 && lng < 132)) return NextResponse.json({ error: "회사 위치를 먼저 골라 주세요." }, { status: 400 });
  const result = await findCommuteApartments({
    // 같은 회사 검색이 CDN에서 재사용되도록 좌표를 약 100m 단위로 맞춘다.
    lat: Math.round(lat * 1000) / 1000, lng: Math.round(lng * 1000) / 1000,
    mode: p.get("mode") === "jeonse" ? "jeonse" : "sale",
    budget: num(p.get("budget"), 50000, 1000, 1000000),
    minBudget: num(p.get("min"), 0, 0, 1000000),
    maxMinutes: num(p.get("minutes"), 40, 10, 90),
    minPyeong: num(p.get("minPy"), 0, 0, 100),
    maxPyeong: num(p.get("maxPy"), 100, 0, 200),
    minHouseholds: num(p.get("hh"), 0, 0, 5000),
    maxAge: num(p.get("age"), 0, 0, 60),
  });
  return NextResponse.json(result, { headers: { "Cache-Control": "public, max-age=600, s-maxage=21600, stale-while-revalidate=86400" } });
}
