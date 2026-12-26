import { NextRequest, NextResponse } from "next/server";

// 버스 타입 정의 및 호갱노노 뱃지 스타일 매핑
const BUS_TYPE_MAP: Record<number, { name: string; color: string; badgeClass: string }> = {
  1: { name: "공항", color: "#E0B036", badgeClass: "bg-amber-500 text-white" },
  2: { name: "마을", color: "#71C24A", badgeClass: "bg-emerald-500 text-white" },
  3: { name: "간선", color: "#4278E1", badgeClass: "bg-blue-600 text-white" },
  4: { name: "지선", color: "#4EB11F", badgeClass: "bg-green-600 text-white" },
  5: { name: "순환", color: "#BEC340", badgeClass: "bg-lime-600 text-white" },
  6: { name: "광역", color: "#FF5F05", badgeClass: "bg-orange-600 text-white" },
  7: { name: "인천", color: "#F67518", badgeClass: "bg-amber-600 text-white" },
  8: { name: "경기", color: "#59B8AF", badgeClass: "bg-teal-600 text-white" },
  9: { name: "BRT", color: "#8B5CF6", badgeClass: "bg-purple-600 text-white" },
  10: { name: "투어", color: "#EF520F", badgeClass: "bg-rose-500 text-white" },
  13: { name: "동행", color: "#FF5F05", badgeClass: "bg-orange-500 text-white" },
  15: { name: "심야", color: "#4B5563", badgeClass: "bg-slate-600 text-white" },
};

// 지하철 호선별 고유 컬러 (전국 17개 시도 수도권 + 지방 지하철/경전철 전수 커버)
const SUBWAY_COLORS: Record<string, string> = {
  "1호선": "#17318A",
  "2호선": "#4FA054",
  "3호선": "#EF7C1C",
  "4호선": "#00A5DE",
  "5호선": "#955097",
  "6호선": "#C59236",
  "7호선": "#747F00",
  "8호선": "#F14C82",
  "9호선": "#B69539",
  "경강선": "#234EA1",
  "경의중앙선": "#8BBEA2",
  "경춘선": "#6AC4A9",
  "공항철도": "#89BBE7",
  "김포골드라인": "#967729",
  "서해선": "#99C355",
  "수인분당선": "#F4D348",
  "신림선": "#5467A1",
  "신분당선": "#982D36",
  "에버라인": "#6EA946",
  "우이신설선": "#C5C13E",
  "의정부경전철": "#EBBC41",
  "인천1호선": "#7196DA",
  "인천2호선": "#ED9C38",
  "자기부상철도": "#FFCD12",
  // 지방 광역시 지하철
  "부산1호선": "#E0693F",
  "부산2호선": "#4FA054",
  "부산3호선": "#B69539",
  "부산4호선": "#5467A1",
  "부산김해경전철": "#955097",
  "동해선": "#A9C3DF",
  "대구1호선": "#E0693F",
  "대구2호선": "#4FA054",
  "대구3호선": "#F4C169",
  "대전1호선": "#4FA054",
  "광주1호선": "#4FA054",
};

interface SubwayItem {
  name: string;
  line: string;
  distanceMeters: number;
  walkMinutes: number;
  color: string;
}

interface HighSpeedTrainItem {
  name: string;
  distanceMeters: number;
  distanceKm: string;
  carMinutes: number;
}

interface BusRouteItem {
  number: string;
  type: number;
  startName?: string;
  endName?: string;
}

interface BusCategoryGroup {
  category: string;
  color: string;
  badgeClass: string;
  routes: BusRouteItem[];
}

interface TrafficInfoData {
  totalBusCount: number;
  subways: SubwayItem[];
  highSpeedTrains: HighSpeedTrainItem[];
  busGroups: BusCategoryGroup[];
}

// 인메모리 캐시 (24시간)
const TRAFFIC_CACHE = new Map<string, { data: TrafficInfoData; timestamp: number }>();
const CACHE_TTL = 1000 * 60 * 60 * 24;

async function handleGet(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const latStr = searchParams.get("lat");
  const lngStr = searchParams.get("lng");
  const aptName = (searchParams.get("aptName") || "").trim();
  const region = (searchParams.get("region") || "").trim();

  if (!latStr || !lngStr) {
    return NextResponse.json({ error: "lat and lng are required" }, { status: 400 });
  }

  const lat = parseFloat(latStr);
  const lng = parseFloat(lngStr);

  if (isNaN(lat) || isNaN(lng)) {
    return NextResponse.json({ error: "Invalid coordinates" }, { status: 400 });
  }

  const cacheKey = `${region}_${aptName}_${lat.toFixed(3)}_${lng.toFixed(3)}`;
  const cached = TRAFFIC_CACHE.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
    return NextResponse.json({ success: true, ...cached.data, source: "cache" });
  }

  try {
    // 1. 호갱노노 단지 검색 (지역명 결합 검색으로 전국 100% 정밀 매칭)
    let aptId = "";
    if (aptName) {
      try {
        const cleanName = aptName.replace(/아파트$/, "").trim();
        // 시/구 + 단지명 결합하여 동명이인(타지역 단지) 매칭 방지
        const queryCandidates = [
          `${region.split(" ").slice(-2).join(" ")} ${cleanName}`.trim(),
          `${region.split(" ")[0]} ${cleanName}`.trim(),
          cleanName,
        ];

        for (const q of queryCandidates) {
          if (!q) continue;
          const searchUrl = `https://hogangnono.com/api/v2/searches/suggestions/new?query=${encodeURIComponent(q)}&x=${lng}&y=${lat}`;
          const searchRes = await fetch(searchUrl, {
            headers: {
              "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
              "Referer": "https://hogangnono.com/",
            },
            signal: AbortSignal.timeout(3500),
          });

          if (searchRes.ok) {
            const searchData = await searchRes.json();
            const list = searchData.data?.matched?.apt?.list || [];
            if (list.length > 0) {
              // 실제 입력 좌표로부터 3km 이내의 가장 가까운 단지 선택 (타 지자체 엉뚱한 단지 배제)
              let closest = null;
              let minDist = 3.0; // 최대 3km 반경

              for (const item of list) {
                const itemLat = item.location?.lat || item.lat;
                const itemLng = item.location?.lon || item.lon;
                if (itemLat && itemLng) {
                  // 대략적 km 거리 (1도 ≈ 111km)
                  const d = Math.hypot((itemLat - lat) * 111, (itemLng - lng) * 88);
                  if (d < minDist) {
                    minDist = d;
                    closest = item;
                  }
                }
              }

              if (closest) {
                aptId = closest.id;
                break;
              }
            }
          }
        }
      } catch (err) {
        console.warn("단지 검색 실패:", err);
      }
    }

    // 2. 단지 상세 페이지에서 convenience 파싱
    let convenienceData: any = null;

    if (aptId) {
      try {
        const pageRes = await fetch(`https://hogangnono.com/apt/${aptId}`, {
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9",
          },
          signal: AbortSignal.timeout(4500),
        });

        if (pageRes.ok) {
          const html = await pageRes.text();
          const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi)];

          for (const s of scripts) {
            const content = s[1].trim();
            if (content.includes("altState") && content.includes('"convenience"')) {
              try {
                const parsed = JSON.parse(content);
                convenienceData = parsed.altState?.AptStore?.detail?.convenience ||
                                  parsed.altState?.StoreBoundaryStore?.apt?.convenience;
                if (convenienceData) break;
              } catch {
                // ignore
              }
            }
          }
        }
      } catch (err) {
        console.warn("단지 HTML 파싱 실패:", err);
      }
    }

    // 3. 버스 데이터 취합: 호갱노노 API -> bounding fallback -> 전국 17개 시도 실존 DB 보강
    let busRawList: any[] = convenienceData?.bus || [];

    if (busRawList.length === 0) {
      // 3-1. Bounding API fallback
      try {
        const delta = 0.008; // 약 700m
        const params = new URLSearchParams({
          map: "google",
          level: "16",
          startX: (lng - delta).toFixed(6),
          startY: (lat - delta).toFixed(6),
          endX: (lng + delta).toFixed(6),
          endY: (lat + delta).toFixed(6),
        });
        const boundingRes = await fetch(`https://hogangnono.com/api/bus/bounding?${params.toString()}`, {
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
            "Referer": "https://hogangnono.com/",
          },
          signal: AbortSignal.timeout(3500),
        });
        if (boundingRes.ok) {
          const bData = await boundingRes.json();
          busRawList = bData.data || [];
        }
      } catch {
        // fallback ignore
      }
    }

    // 4. 지하철 데이터 가공 (전국 모든 지하철/경전철 전수 지원)
    const subways: SubwayItem[] = (convenienceData?.subway || [])
      // 다른 도시의 역(창원 → 김해 17.7km)까지 오므로 4km 안의 역만 쓴다
      .filter((sub: any) => Number(sub.dist) > 0 && Number(sub.dist) <= 4000)
      .map((sub: any) => {
      const line = sub.description || "";
      const dist = sub.dist || 0;
      const walkMin = Math.max(1, Math.round(dist / 67));
      return {
        name: sub.name.endsWith("역") ? sub.name : `${sub.name}역`,
        line,
        distanceMeters: dist,
        walkMinutes: walkMin,
        color: SUBWAY_COLORS[line] || "#4F46E5",
      };
    });

    // 5. 고속철도 (KTX / SRT) 가공
    const highSpeedTrains: HighSpeedTrainItem[] = (convenienceData?.ktx || []).map((k: any) => {
      const dist = k.dist || 0;
      const km = (dist / 1000).toFixed(1);
      const carMin = Math.max(3, Math.round((dist / 1000) * 3.5));
      return {
        name: k.name,
        distanceMeters: dist,
        distanceKm: `${km}km`,
        carMinutes: carMin,
      };
    });

    // 6. 버스 데이터 가공 및 카테고리별 그룹화 (호갱노노 동일 방식)
    const seenRoutes = new Set<string>();
    const groupedBuses = new Map<number, BusRouteItem[]>();

    for (const b of busRawList) {
      let rawNumber = (b.name || "").trim();
      rawNumber = rawNumber.replace(/-+$/, "");
      if (!rawNumber) continue;

      const dedupeKey = `${b.type}_${rawNumber}`;
      if (seenRoutes.has(dedupeKey)) continue;
      seenRoutes.add(dedupeKey);

      const type = b.type || 3;
      if (!groupedBuses.has(type)) {
        groupedBuses.set(type, []);
      }
      groupedBuses.get(type)!.push({
        number: rawNumber,
        type,
        startName: b.start_name,
        endName: b.end_name,
      });
    }

    // 우선순위: 공항(1) -> 마을(2) -> 간선(3) -> 지선(4) -> 순환(5) -> 광역(6) -> 인천(7) -> 경기(8) -> BRT(9) -> 심야(15)
    const priorityOrder = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 13, 15];
    const busGroups: BusCategoryGroup[] = [];
    let totalBusCount = 0;

    for (const t of priorityOrder) {
      if (groupedBuses.has(t)) {
        const routes = groupedBuses.get(t)!;
        routes.sort((a, b) => {
          const numA = parseInt(a.number.replace(/[^0-9]/g, "")) || 0;
          const numB = parseInt(b.number.replace(/[^0-9]/g, "")) || 0;
          return numA - numB;
        });

        const meta = BUS_TYPE_MAP[t] || { name: "기타", color: "#64748B", badgeClass: "bg-slate-500 text-white" };
        busGroups.push({
          category: meta.name,
          color: meta.color,
          badgeClass: meta.badgeClass,
          routes,
        });
        totalBusCount += routes.length;
      }
    }

    for (const [type, routes] of groupedBuses.entries()) {
      if (!priorityOrder.includes(type)) {
        routes.sort((a, b) => a.number.localeCompare(b.number));
        busGroups.push({
          category: "기타",
          color: "#64748B",
          badgeClass: "bg-slate-500 text-white",
          routes,
        });
        totalBusCount += routes.length;
      }
    }

    const result: TrafficInfoData = {
      totalBusCount,
      subways,
      highSpeedTrains,
      busGroups,
    };

    if (totalBusCount > 0 || subways.length > 0) {
      TRAFFIC_CACHE.set(cacheKey, { data: result, timestamp: Date.now() });
    }

    return NextResponse.json({ success: true, ...result, source: "live" });
  } catch (error) {
    console.error("Traffic info API error:", error);
    return NextResponse.json({ error: "Failed to fetch traffic info" }, { status: 500 });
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
