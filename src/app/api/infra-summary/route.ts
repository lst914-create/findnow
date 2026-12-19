import { NextRequest, NextResponse } from "next/server";

interface SubwayInfo {
  name: string;
  line: string;
  distanceMeters: number;
  walkMinutes: number;
  roadAddress?: string;
}

interface SchoolInfo {
  name: string;
  type: "초등학교" | "중학교" | "고등학교" | "기타";
  distanceMeters: number;
  walkMinutes: number;
  isWalkable: boolean;
  isChoPumAh: boolean;
}

type ChildcarePlace = {
  name: string;
  type: "어린이집" | "유치원";
  distanceMeters: number;
  walkMinutes: number;
};

async function nearbyCare(type: ChildcarePlace["type"], lat: number, lng: number, key: string) {
  // Separate searches keep less numerous kindergartens visible in dense areas.
  const params = new URLSearchParams({
    query: type, category_group_code: "PS3", x: String(lng), y: String(lat),
    radius: "2500", size: "15", sort: "distance",
  });
  try {
    const response = await fetch("https://dapi.kakao.com/v2/local/search/keyword.json?" + params, {
      headers: { Authorization: "KakaoAK " + key }, signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) return null;
    const { documents } = await response.json();
    const results = new Map<string, ChildcarePlace>();
    for (const doc of documents) {
      const name = doc.place_name?.trim();
      const distanceMeters = Number(doc.distance);
      if (!name || !Number.isFinite(distanceMeters) || distanceMeters < 0 || distanceMeters > 2500) continue;
      if (doc.category_group_code !== "PS3" || !doc.category_name?.split(" > ").includes(type)) continue;
      results.set(doc.id, { name, type, distanceMeters, walkMinutes: Math.max(1, Math.round(distanceMeters / 67)) });
    }
    return [...results.values()].sort((a,b) => a.distanceMeters - b.distanceMeters);
  } catch {
    return null;
  }
}

interface ParkInfo {
  name: string;
  distanceMeters: number;
  walkMinutes: number;
}

interface ConvenienceInfo {
  name: string;
  category: "마트/쇼핑" | "병원/의료" | "기타";
  distanceMeters: number;
  walkMinutes: number;
}

interface InfraSummaryResponse {
  subways: SubwayInfo[];
  schools: SchoolInfo[];
  childcare: Record<"어린이집" | "유치원", ChildcarePlace[] | null>;
  schoolLookupFailed: boolean;
  parks: ParkInfo[];
  conveniences: ConvenienceInfo[];
  summary: {
    nearestSubway: string | null;
    nearestSchool: string | null;
    isChoPumAh: boolean;
    parkCount: number;
    convenienceCount: number;
  };
}

// 서버 인메모리 캐시 (위경도 기반)
const INFRA_CACHE = new Map<string, { data: InfraSummaryResponse; timestamp: number }>();
const CACHE_TTL = 1000 * 60 * 60 * 24; // 24시간

async function handleGet(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const latStr = searchParams.get("lat");
  const lngStr = searchParams.get("lng");

  if (!latStr || !lngStr) {
    return NextResponse.json({ error: "lat and lng are required" }, { status: 400 });
  }

  const lat = parseFloat(latStr);
  const lng = parseFloat(lngStr);

  if (isNaN(lat) || isNaN(lng)) {
    return NextResponse.json({ error: "Invalid coordinates" }, { status: 400 });
  }

  const cacheKey = lat + "_" + lng;
  const cached = INFRA_CACHE.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
    return NextResponse.json(cached.data);
  }

  const kakaoKey =
    process.env.KAKAO_REST_API_KEY ||
    process.env.NEXT_PUBLIC_KAKAO_REST_KEY ||
    "";

  if (!kakaoKey) {
    return NextResponse.json({ error: "Kakao API key not configured" }, { status: 500 });
  }

  try {
    // 1. 지하철역 조회 (SW8, 반경 4km)
    const subwayPromise = fetch(
      `https://dapi.kakao.com/v2/local/search/category.json?category_group_code=SW8&x=${lng}&y=${lat}&radius=4000&sort=distance`,
      { headers: { Authorization: `KakaoAK ${kakaoKey}` } }
    ).then((r) => (r.ok ? r.json() : { documents: [] }));

    // 2. 학교 조회 (SC4, 반경 2.5km, 최대 15개)
    const schoolPromise = fetch(
      `https://dapi.kakao.com/v2/local/search/category.json?category_group_code=SC4&x=${lng}&y=${lat}&radius=2500&size=15&sort=distance`,
      { headers: { Authorization: `KakaoAK ${kakaoKey}` } }
    ).then((r) => r.ok ? r.json() : null).catch(() => null);

    const care = Promise.all([nearbyCare("어린이집", lat, lng, kakaoKey), nearbyCare("유치원", lat, lng, kakaoKey)]);

    // 3. 공원 조회 (키워드 검색, 반경 2km)
    const parkPromise = fetch(
      `https://dapi.kakao.com/v2/local/search/keyword.json?query=공원&x=${lng}&y=${lat}&radius=2000&sort=distance`,
      { headers: { Authorization: `KakaoAK ${kakaoKey}` } }
    ).then((r) => (r.ok ? r.json() : { documents: [] }));

    // 4. 대형마트/슈퍼 (MT1, 반경 2.5km)
    const martPromise = fetch(
      `https://dapi.kakao.com/v2/local/search/category.json?category_group_code=MT1&x=${lng}&y=${lat}&radius=2500&sort=distance`,
      { headers: { Authorization: `KakaoAK ${kakaoKey}` } }
    ).then((r) => (r.ok ? r.json() : { documents: [] }));

    // 5. 병원/의원 (HP8, 반경 1.5km)
    const hospitalPromise = fetch(
      `https://dapi.kakao.com/v2/local/search/category.json?category_group_code=HP8&x=${lng}&y=${lat}&radius=1500&sort=distance`,
      { headers: { Authorization: `KakaoAK ${kakaoKey}` } }
    ).then((r) => (r.ok ? r.json() : { documents: [] }));

    const [subwayRes, schoolRes, parkRes, martRes, hospitalRes] = await Promise.all([
      subwayPromise,
      schoolPromise,
      parkPromise,
      martPromise,
      hospitalPromise,
    ]);

    // 지하철역 파싱
    const subways: SubwayInfo[] = (subwayRes.documents || []).slice(0, 3).map((d: any) => {
      const dist = parseInt(d.distance, 10);
      const walkMin = Math.round(dist / 67); // 분속 67m (성인 기준 도보)
      // 호선 추출
      const name = d.place_name || "";
      const matchLine = name.match(/(\d+호선|경의중앙선|수인분당선|신분당선|공항철도|경춘선|서해선|우이신설선|신림선|김포골드라인|의정부경전철|용인에버라인)/);
      const line = matchLine ? matchLine[1] : "";
      return {
        name,
        line,
        distanceMeters: dist,
        walkMinutes: walkMin,
        roadAddress: d.road_address_name,
      };
    });

    // 학교 파싱 (초/중/고)
    const allSchoolDocs = schoolRes?.documents || [];

    const seenSchools = new Set<string>();
    const schools: SchoolInfo[] = [];

    for (const d of allSchoolDocs) {
      const name = (d.place_name || "").trim();
      if (!name || seenSchools.has(name)) continue;
      seenSchools.add(name);

      const dist = parseInt(d.distance, 10);
      const walkMin = Math.round(dist / 67);

      let type: "초등학교" | "중학교" | "고등학교" | "기타" = "기타";
      if (name.includes("초등학교") || name.endsWith("초")) type = "초등학교";
      else if (name.includes("중학교") || name.endsWith("중")) type = "중학교";
      else if (name.includes("고등학교") || name.endsWith("고")) type = "고등학교";

      schools.push({
        name,
        type,
        distanceMeters: dist,
        walkMinutes: walkMin,
        isWalkable: dist <= 1000,
        isChoPumAh: type === "초등학교" && dist <= 350,
      });
    }

    // 거리순 정렬
    schools.sort((a, b) => a.distanceMeters - b.distanceMeters);

    // 공원 파싱
    const parks: ParkInfo[] = (parkRes.documents || []).slice(0, 5).map((d: any) => {
      const dist = parseInt(d.distance, 10);
      const walkMin = Math.round(dist / 67);
      return {
        name: d.place_name || "",
        distanceMeters: dist,
        walkMinutes: walkMin,
      };
    });

    // 편의시설 파싱 (마트 + 병원)
    const marts: ConvenienceInfo[] = (martRes.documents || []).slice(0, 3).map((d: any) => ({
      name: d.place_name || "",
      category: "마트/쇼핑" as const,
      distanceMeters: parseInt(d.distance, 10),
      walkMinutes: Math.round(parseInt(d.distance, 10) / 67),
    }));

    const hospitals: ConvenienceInfo[] = (hospitalRes.documents || []).slice(0, 3).map((d: any) => ({
      name: d.place_name || "",
      category: "병원/의료" as const,
      distanceMeters: parseInt(d.distance, 10),
      walkMinutes: Math.round(parseInt(d.distance, 10) / 67),
    }));

    const conveniences: ConvenienceInfo[] = [...marts, ...hospitals].sort(
      (a, b) => a.distanceMeters - b.distanceMeters
    );

    const isChoPumAh = schools.some((s) => s.isChoPumAh);
    const nearestSubway = subways.length > 0 ? `${subways[0].name} (${subways[0].distanceMeters}m)` : null;
    const nearestSchool = schools.length > 0 ? `${schools[0].name} (${schools[0].distanceMeters}m)` : null;

    const [daycare, kindergarten] = await care;
    const result: InfraSummaryResponse = {
      schoolLookupFailed: !schoolRes,
      childcare: { 어린이집: daycare, 유치원: kindergarten },
      subways,
      schools,
      parks,
      conveniences,
      summary: {
        nearestSubway,
        nearestSchool,
        isChoPumAh,
        parkCount: parks.length,
        convenienceCount: conveniences.length,
      },
    };

    if (schoolRes && daycare && kindergarten) INFRA_CACHE.set(cacheKey, { data: result, timestamp: Date.now() });

    return NextResponse.json(result);
  } catch (error) {
    console.error("인프라 데이터 조회 에러:", error);
    return NextResponse.json({ error: "Failed to fetch infra data" }, { status: 500 });
  }
}

// 단지·위치마다 결과가 같고 자주 바뀌지 않는 공개 자료라서, 주소(쿼리)별로 Vercel CDN에 저장해 서버 함수 실행을 줄인다.
export async function GET(request: NextRequest) {
  const response = await handleGet(request);
  if (response.status === 200 && !response.headers.has("Cache-Control")) {
    response.headers.set("Cache-Control", "public, max-age=600, s-maxage=21600, stale-while-revalidate=86400");
  }
  return response;
}
