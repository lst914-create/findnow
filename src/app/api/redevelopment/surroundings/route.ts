import { NextRequest, NextResponse } from "next/server";
import type { SchoolInfo, TransitInfo } from "@/lib/redevelopment";

/**
 * GET /api/redevelopment/surroundings?lat=..&lng=..
 * 구역 중심 주변의 초·중·고등학교와 지하철역을 카카오 로컬로 찾아 거리순으로 돌려준다.
 * (시내버스 정류장은 카카오 로컬에 없고, 공공 정류소 API는 키 등록이 안 되어 있어 아직 넣지 않는다.)
 * 구역 자료에 학군·교통 목록이 없는 곳(대부분)을 채우기 위한 것. 위치마다 결과가 같아 CDN에 7일 둔다.
 */
type Doc = { place_name: string; distance: string; category_name: string };

const walkMinutes = (m: number) => Math.max(1, Math.round(m / 67)); // 성인 보행 약 4km/h
const distanceText = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1)}km` : `${m}m`);

async function kakao(path: string, key: string): Promise<Doc[]> {
  const response = await fetch(`https://dapi.kakao.com/v2/local/search/${path}`, {
    headers: { Authorization: `KakaoAK ${key}` }, signal: AbortSignal.timeout(5000),
  }).catch(() => null);
  if (!response?.ok) return [];
  return ((await response.json()).documents || []) as Doc[];
}

export async function GET(request: NextRequest) {
  const lat = Number(request.nextUrl.searchParams.get("lat"));
  const lng = Number(request.nextUrl.searchParams.get("lng"));
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return NextResponse.json({ error: "lat, lng가 필요합니다." }, { status: 400 });
  }
  const key = process.env.KAKAO_REST_API_KEY || process.env.NEXT_PUBLIC_KAKAO_REST_KEY || "";
  if (!key) return NextResponse.json({ schools: [], transit: [] });
  const at = `x=${lng}&y=${lat}&sort=distance`;

  const [schoolDocs, stationDocs] = await Promise.all([
    kakao(`category.json?category_group_code=SC4&${at}&radius=2000&size=15`, key),
    kakao(`category.json?category_group_code=SW8&${at}&radius=2000&size=15`, key),
  ]);

  // 학교: 초·중·고 각각 가까운 순 최대 2곳 (분교·특수·대안학교는 제외)
  const schools: SchoolInfo[] = [];
  for (const type of ["초등학교", "중학교", "고등학교"] as const) {
    schoolDocs
      // "OO중학교 교무실"처럼 학교 안 시설이 따로 잡히므로 이름이 학교 종류로 끝나는 것만 쓴다
      .filter((d) => d.category_name.endsWith(type) && d.place_name.trim().endsWith(type) && !/분교|특수|대안|병설/.test(d.place_name))
      .slice(0, 2)
      .forEach((d) => schools.push({ name: d.place_name, type, distance: distanceText(Number(d.distance)), walkMinutes: walkMinutes(Number(d.distance)) }));
  }

  // 지하철: 같은 역 이름(환승역은 노선별로 따로 나온다)은 노선을 합쳐 한 줄로, 최대 3역
  const stations = new Map<string, { lines: string[]; m: number }>();
  for (const d of stationDocs) {
    const [name] = d.place_name.split(" ");
    const line = (d.category_name.split(" > ").pop() || "").replace(/^수도권\s*/, "");
    const hit = stations.get(name);
    if (hit) { if (line && !hit.lines.includes(line)) hit.lines.push(line); }
    else if (stations.size < 3) stations.set(name, { lines: line ? [line] : [], m: Number(d.distance) });
  }
  const transit: TransitInfo[] = [
    ...[...stations].map(([name, s]) => ({ type: "지하철" as const, name, line: s.lines.join("·"), distance: distanceText(s.m), walkMinutes: walkMinutes(s.m) })),
  ];

  return NextResponse.json({ schools, transit }, {
    headers: { "Cache-Control": "public, max-age=3600, s-maxage=604800, stale-while-revalidate=604800" },
  });
}
