import { NextRequest, NextResponse } from "next/server";
import { searchCompanies } from "@/lib/commuteSearch";

// GET /api/commute/company?q=삼성전자 수원 → 회사(근무지) 후보와 좌표
export async function GET(request: NextRequest) {
  const q = (request.nextUrl.searchParams.get("q") || "").trim().slice(0, 60);
  if (q.length < 2) return NextResponse.json({ places: [] });
  try {
    const places = await searchCompanies(q);
    return NextResponse.json({ places }, { headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400" } });
  } catch {
    return NextResponse.json({ error: "회사 위치를 찾지 못했습니다. 잠시 후 다시 시도해 주세요." }, { status: 502 });
  }
}
