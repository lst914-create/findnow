import { NextRequest, NextResponse } from "next/server";
import { computeSupplyVolume } from "@/lib/supplyVolume";

async function handleGet(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const result = await computeSupplyVolume({
    aptId: searchParams.get("aptId"),
    lat: Number(searchParams.get("lat")),
    lng: Number(searchParams.get("lng")),
    periodStart: searchParams.get("periodStart"),
    periodEnd: searchParams.get("periodEnd"),
  });
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json(result);
}

// 단지·위치마다 결과가 같고 자주 바뀌지 않는 공개 자료라서, 주소(쿼리)별로 Vercel CDN에 저장해 서버 함수 실행을 줄인다.
export async function GET(request: NextRequest) {
  const response = await handleGet(request);
  if (response.status === 200 && !response.headers.has("Cache-Control")) {
    response.headers.set("Cache-Control", "public, max-age=600, s-maxage=21600, stale-while-revalidate=86400");
  }
  return response;
}
