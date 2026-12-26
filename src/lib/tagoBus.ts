import "server-only";
import { unstable_cache } from "next/cache";

/** 국토교통부(TAGO) 버스정류소정보. 수도권 자료만 있는 기존 버스 정보의 빈 곳(지방 138개 시·군)을 채운다. */
const BASE = "https://apis.data.go.kr/1613000/BusSttnInfoInqireService";
const MONTH = 30 * 86400;
/** 전체 이용자가 접속 30개를 나눠 쓰는 API라 많이 부르면 "가용한 세션이 존재하지 않습니다"로 거절된다. */
const CONCURRENCY = 4;
const MAX_STOPS = 10;
const ATTEMPTS = 3;
/** 이 시간이 지나면 새 정류소를 더 부르지 않고, 찾은 노선만 돌려준다. */
const BUDGET_MS = 25_000;

interface Stop { city: string; id: string; name: string }
interface Route { number: string; category: string; start: string; end: string }
export interface BusRoutes {
  total: number;
  groups: { category: string; color: string; routes: { number: string; startName?: string; endName?: string }[] }[];
  /** 일부 정류소를 읽지 못했으면 false. 이때는 결과를 오래 저장하지 않는다. */
  complete: boolean;
}

function apiKey(): string {
  const raw = (process.env.DATA_GO_KR_API_KEY || "").trim();
  try { return decodeURIComponent(raw); } catch { return raw; }
}

async function call(path: string, params: Record<string, string>): Promise<Record<string, unknown>[]> {
  const key = apiKey();
  if (!key) throw new Error("DATA_GO_KR_API_KEY가 없습니다");
  const url = `${BASE}/${path}?${new URLSearchParams({ serviceKey: key, _type: "json", numOfRows: "200", pageNo: "1", ...params })}`;
  let reason = "";
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    try {
      const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(8000) });
      const text = await res.text();
      const body = JSON.parse(text)?.response;
      // 정류소나 노선이 정말 없는 것(코드 00, 0건)과 호출 실패를 구분한다
      if (res.ok && body?.header?.resultCode === "00") return [].concat(body.body?.items?.item || []);
      reason = `${res.status} ${body?.header?.resultMsg || ""}`;
    } catch (error) {
      reason = error instanceof Error ? error.name : "unknown"; // 주소에 키가 들어 있어 전체 오류는 남기지 않는다
    }
  }
  throw new Error(`TAGO ${path} 실패: ${reason}`);
}

/** 반경 500m 안의 정류소 (가까운 순). 실패하면 던지므로 저장되지 않는다. */
const nearbyStops = unstable_cache(async (lat: string, lng: string): Promise<Stop[]> => {
  const rows = await call("getCrdntPrxmtSttnList", { gpsLati: lat, gpsLong: lng });
  const distance = (r: Record<string, unknown>) => Math.hypot((Number(r.gpslati) - Number(lat)) * 111, (Number(r.gpslong) - Number(lng)) * 88);
  return rows.sort((a, b) => distance(a) - distance(b)).map((r) => ({ city: String(r.citycode), id: String(r.nodeid), name: String(r.nodenm) }));
}, ["tago-stops-v1"], { revalidate: MONTH });

const stopRoutes = unstable_cache(async (city: string, id: string): Promise<Route[]> => {
  const rows = await call("getSttnThrghRouteList", { cityCode: city, nodeid: id });
  return rows.map((r) => ({
    // "132(푸르지오1차 출발)"처럼 붙은 운행 설명은 떼고 번호만 쓴다
    number: String(r.routeno ?? "").replace(/\(.*$/, "").trim(),
    category: String(r.routetp || "").replace(/버스$/, "").trim() || "기타",
    start: String(r.startnodenm || ""),
    end: String(r.endnodenm || ""),
  })).filter((r) => r.number);
}, ["tago-routes-v2"], { revalidate: MONTH });

const COLORS: Record<string, string> = {
  공항: "#8B5E3C", 급행: "#DC2626", 광역: "#DC2626", 직행좌석: "#DC2626", 좌석: "#7C3AED", 간선: "#2563EB",
  지선: "#16A34A", 일반: "#16A34A", 순환: "#CA8A04", 마을: "#65A30D", 농어촌: "#0D9488", 심야: "#1E293B",
};
const ORDER = Object.keys(COLORS);

export async function getBusRoutes(lat: number, lng: number): Promise<BusRoutes> {
  const deadline = Date.now() + BUDGET_MS;
  const all = await nearbyStops(lat.toFixed(5), lng.toFixed(5));
  // 길 양쪽의 같은 이름 정류소는 노선이 거의 같으므로 가까운 쪽만 부른다
  const seen = new Set<string>();
  const stops = all.filter((s) => !seen.has(`${s.city}|${s.name}`) && seen.add(`${s.city}|${s.name}`)).slice(0, MAX_STOPS);

  const found = new Map<string, Route>();
  let next = 0, failed = 0;
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
    while (next < stops.length) {
      const stop = stops[next++];
      if (Date.now() > deadline) { failed++; continue; }
      try {
        for (const r of await stopRoutes(stop.city, stop.id)) if (!found.has(`${r.category}|${r.number}`)) found.set(`${r.category}|${r.number}`, r);
      } catch (error) {
        failed++;
        console.warn("[tago-bus]", error instanceof Error ? error.message : error);
      }
    }
  }));
  if (stops.length && failed === stops.length) throw new Error("정류소 노선을 하나도 읽지 못했습니다");

  const groups = new Map<string, Route[]>();
  for (const r of found.values()) groups.set(r.category, [...(groups.get(r.category) || []), r]);
  const rank = (c: string) => (ORDER.includes(c) ? ORDER.indexOf(c) : ORDER.length);
  return {
    total: found.size,
    complete: failed === 0,
    groups: [...groups].sort(([a], [b]) => rank(a) - rank(b)).map(([category, routes]) => ({
      category,
      color: COLORS[category] || "#64748B",
      routes: routes.sort((a, b) => a.number.localeCompare(b.number, "ko", { numeric: true })).map((r) => ({ number: r.number, startName: r.start, endName: r.end })),
    })),
  };
}
