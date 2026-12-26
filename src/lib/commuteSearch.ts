// 직장 위치 기준으로 예산·조건에 맞는 아파트를 찾는다 (서버 전용).
// 회사 위치: 카카오 장소 검색. 가격: 매일 만드는 R2 대표 실거래가 인덱스. 통근 시간: 직선거리로 추린 뒤
// 상위 단지만 카카오모빌리티 길찾기로 실제 자동차 소요 시간을 받는다.
import masterApartments from "@/lib/apartments-master.json";
import apartmentOverrides from "@/lib/apartment-overrides.json";
import { APARTMENTS_DATA, getCanonicalApartmentId, type Apartment } from "@/lib/apartments";
import { resolveLawdCode, type MarkerPrices } from "@/lib/markerPriceLogic";
import { getR2MarkerPriceIndex } from "@/lib/r2TransactionArchive";
import { transactionSites } from "@/lib/transactionSites";

const kakaoKey = () => process.env.KAKAO_REST_API_KEY || "";

export type CompanyPlace = { id: string; name: string; category: string; address: string; lat: number; lng: number };

// 회사가 아닌 장소(출입문, 서비스센터, 음식점 등)는 뺀다.
const NOT_WORKPLACE = /입출구|음식점|카페|간식|서비스센터|자동차정비|주차장|숙박|편의점|은행|새마을금고|판매|문구|미용|약국|주유소|대리점|베스트샵|정류장/;
const WORKPLACE = /서비스,산업|기업|빌딩|공공|사무|연구|학교|병원|공장|산업단지|테크노/;

export async function searchCompanies(query: string): Promise<CompanyPlace[]> {
  const url = new URL("https://dapi.kakao.com/v2/local/search/keyword.json");
  url.searchParams.set("query", query);
  url.searchParams.set("size", "15");
  const response = await fetch(url, { headers: { Authorization: `KakaoAK ${kakaoKey()}` }, next: { revalidate: 86400 } });
  if (!response.ok) throw new Error(`kakao local ${response.status}`);
  const data = (await response.json()) as { documents?: { id: string; place_name: string; category_name: string; road_address_name: string; address_name: string; x: string; y: string }[] };
  const places = (data.documents || [])
    .filter((d) => !NOT_WORKPLACE.test(d.category_name))
    .map((d) => ({ id: d.id, name: d.place_name, category: d.category_name.split(" > ").slice(-1)[0] || d.category_name, address: d.road_address_name || d.address_name, lat: Number(d.y), lng: Number(d.x), work: WORKPLACE.test(d.category_name) }))
    .filter((d) => Number.isFinite(d.lat) && Number.isFinite(d.lng));
  // 회사로 보이는 곳을 앞에 둔다 (카카오 순서는 유지).
  return [...places.filter((p) => p.work), ...places.filter((p) => !p.work)].slice(0, 8).map((p) => ({ id: p.id, name: p.name, category: p.category, address: p.address, lat: p.lat, lng: p.lng }));
}

export type CommuteQuery = {
  lat: number; lng: number;
  mode: "sale" | "jeonse";
  budget: number;          // 만원. 이 금액 이하 실거래가
  minBudget: number;       // 만원. 너무 싼 단지를 빼고 싶을 때 (0이면 무시)
  maxMinutes: number;      // 자동차 통근 시간 상한
  minPyeong: number; maxPyeong: number;
  minHouseholds: number;
  maxAge: number;          // 준공 후 년수 상한 (0이면 무시)
};

export type CommuteResult = {
  id: string; name: string; region: string; district: string;
  price: number; pyeong: number; areaSqm: number; dealDate: string; floor: number | null; tradeCount: number;
  builtYear: number | null; households: number;
  distanceKm: number; estMinutes: number; carMinutes: number | null; carKm: number | null;
};

const master = new Map([...(masterApartments as Record<string, unknown>[]), ...(apartmentOverrides as Record<string, unknown>[]), ...transactionSites].map((a) => [String(a.id), a as Record<string, unknown>]));

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number) {
  const r = 6371, dLat = ((lat2 - lat1) * Math.PI) / 180, dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(a));
}

/** 직선거리로 자동차 시간을 어림한다: 도로는 직선보다 약 1.35배, 출퇴근 평균 시속 약 32km + 출발·주차 5분. */
export const estimateCarMinutes = (km: number) => Math.round(5 + (km * 1.35 * 60) / 32);
const radiusForMinutes = (minutes: number) => Math.max(3, ((minutes - 5) * 32) / 60 / 1.35) * 1.15;

// 지역 가격 인덱스는 하루 한 번 바뀌므로 서버 인스턴스 안에서 6시간 재사용한다.
const indexCache = new Map<string, { at: number; prices: Record<string, MarkerPrices | null> | null }>();
export const masterRow = (id: string) => master.get(getCanonicalApartmentId(id));
export async function pricesFor(lawd: string) {
  const hit = indexCache.get(lawd);
  if (hit && Date.now() - hit.at < 6 * 3600 * 1000) return hit.prices;
  const index = await getR2MarkerPriceIndex(lawd).catch(() => null);
  const prices = (index?.prices as Record<string, MarkerPrices | null> | undefined) || null;
  indexCache.set(lawd, { at: Date.now(), prices });
  return prices;
}

async function carRoute(from: { lat: number; lng: number }, to: { lat: number; lng: number }) {
  const url = `https://apis-navi.kakaomobility.com/v1/directions?origin=${from.lng},${from.lat}&destination=${to.lng},${to.lat}&priority=TIME&summary=true`;
  try {
    const response = await fetch(url, { headers: { Authorization: `KakaoAK ${kakaoKey()}` }, next: { revalidate: 86400 } });
    if (!response.ok) return null;
    const data = (await response.json()) as { routes?: { result_code: number; summary?: { duration: number; distance: number } }[] };
    const summary = data.routes?.[0]?.result_code === 0 ? data.routes[0].summary : undefined;
    return summary ? { minutes: Math.round(summary.duration / 60), km: Math.round(summary.distance / 100) / 10 } : null;
  } catch {
    return null;
  }
}

export async function findCommuteApartments(query: CommuteQuery) {
  const thisYear = new Date().getFullYear();
  const radius = radiusForMinutes(query.maxMinutes);
  // 1) 반경 안 단지 (임대 전용 제외)
  const nearby: { apt: Apartment; km: number }[] = [];
  for (const apt of APARTMENTS_DATA) {
    if (!apt.lat || !apt.lng || apt.isRentalOnly) continue;
    const km = haversineKm(query.lat, query.lng, apt.lat, apt.lng);
    if (km > radius) continue;
    if (query.minHouseholds && (apt.household_count || 0) < query.minHouseholds) continue;
    if (query.maxAge && (!apt.built_year || thisYear - apt.built_year > query.maxAge)) continue;
    nearby.push({ apt, km });
  }

  // 2) 실거래가 붙이기
  const rows = nearby.flatMap(({ apt, km }) => {
    const row = master.get(getCanonicalApartmentId(apt.id));
    return row ? [{ apt, km, masterId: String(row.id), lawd: resolveLawdCode(row) }] : [];
  });
  const codes = [...new Set(rows.map((r) => r.lawd).filter(Boolean))];
  const indexes = new Map(await Promise.all(codes.map(async (code) => [code, await pricesFor(code)] as const)));

  let priced = 0;
  let cheapest: number | null = null; // 예산만 빼고 다른 조건이 맞는 단지 중 가장 싼 값 (예산이 모자랄 때 안내용)
  const matched: CommuteResult[] = [];
  for (const { apt, km, masterId, lawd } of rows) {
    const trade = indexes.get(lawd)?.[masterId]?.[query.mode];
    if (!trade || !trade.amount) continue;
    priced += 1;
    if (trade.pyeong < query.minPyeong || trade.pyeong > query.maxPyeong) continue;
    const estMinutes = estimateCarMinutes(km);
    if (estMinutes > query.maxMinutes + 10) continue; // 실제 시간은 뒤에서 다시 확인
    if (estMinutes <= query.maxMinutes && trade.amount >= query.minBudget) cheapest = cheapest === null ? trade.amount : Math.min(cheapest, trade.amount);
    if (trade.amount > query.budget || trade.amount < query.minBudget) continue;
    matched.push({
      id: apt.id, name: apt.name, region: apt.region, district: apt.district,
      price: trade.amount, pyeong: trade.pyeong, areaSqm: trade.areaSqm, dealDate: trade.dealDate, floor: trade.floor, tradeCount: trade.tradeCount || 0,
      builtYear: apt.built_year ?? null, households: apt.household_count || 0,
      distanceKm: Math.round(km * 10) / 10, estMinutes, carMinutes: null, carKm: null,
    });
  }

  // 3) 가까운 순 상위 단지만 실제 자동차 시간을 받는다 (길찾기 호출 수 제한).
  matched.sort((a, b) => a.estMinutes - b.estMinutes || b.households - a.households);
  const checked = matched.slice(0, 24);
  const coords = new Map(nearby.map(({ apt }) => [apt.id, { lat: apt.lat!, lng: apt.lng! }]));
  const routes = await Promise.all(checked.map((r) => carRoute(coords.get(r.id)!, query)));
  checked.forEach((r, i) => { r.carMinutes = routes[i]?.minutes ?? null; r.carKm = routes[i]?.km ?? null; });

  const minutesOf = (r: CommuteResult) => r.carMinutes ?? r.estMinutes;
  const results = matched.filter((r) => minutesOf(r) <= query.maxMinutes).sort((a, b) => minutesOf(a) - minutesOf(b) || b.households - a.households);

  return {
    results: results.slice(0, 150),
    stats: {
      nearby: nearby.length,            // 시간 반경 안 단지 수 (세대수·연식 조건 적용 후)
      priced,                           // 그중 이 거래 종류의 실거래가가 있는 단지
      matched: results.length,          // 예산·평형·시간까지 맞는 단지
      radiusKm: Math.round(radius * 10) / 10,
      cheapest,
    },
  };
}
