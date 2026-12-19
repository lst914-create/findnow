import { NextRequest, NextResponse } from "next/server";
import { APARTMENTS_DATA } from "@/lib/apartments";
import { REDEVELOPMENT_DATA } from "@/lib/redevelopment";
import { ledger } from "@/lib/renewalLedger";
import { normalizeRenewalStage } from "@/lib/renewalStage";
import { renewalView } from "@/lib/renewalView";

/**
 * GET /api/redevelopment/compare?id=<zoneId>&lat=&lng=&type=
 * 정비구역 상세의 '입지 & 인근 구역/아파트 비교'용 비교 대상.
 * 반경 안의 비슷한 정비사업(같은 유형 우선) 최대 2곳 + 가장 가까운 아파트로 채워 4곳을 고르고,
 * 현재 구역과 각 대상의 가장 가까운 지하철역·초등학교를 함께 돌려준다.
 */
export type CompareColumn = {
  kind: "zone" | "apt";
  id: string;
  name: string;
  href: string | null;
  label: string;            // 재개발 · 가로주택정비 / 아파트
  distanceM: number | null; // 현재 구역 중심에서
  stage?: string;
  stageDate?: string;
  builtYear?: number | null;
  units?: number | null;
  generalRatio?: number | null;
  areaM2?: number | null;   // 구역 면적
  areaSqm?: number | null;  // 아파트 대표 전용면적
  landPricePerPyeong?: number | null; // 만원/평 (정비구역)
  priceDisplay?: string | null;
  lat: number; lng: number;
  region?: string;          // 아파트 시·군·구 (가격 지역 묶음 조회용)
  station?: { name: string; line: string; distanceM: number } | null;
  school?: { name: string; distanceM: number } | null;
};

const R = 6371000;
function meters(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const rad = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}
const family = (type = "") => (/재건축|리모델링/.test(type) ? "재건축" : /가로|소규모|자율주택|모아/.test(type) ? "소규모" : "재개발");
const CLOSED = /해제|취소|준공|해산|청산|폐지|중단/;

// 같은 좌표(약 50m 격자)의 역·학교 조회 결과를 서버 메모리에 하루 보관한다.
const infraCache = new Map<string, { at: number; station: CompareColumn["station"]; school: CompareColumn["school"] }>();
async function nearestInfra(lat: number, lng: number) {
  const key = `${lat.toFixed(4)},${lng.toFixed(4)}`;
  const hit = infraCache.get(key);
  if (hit && Date.now() - hit.at < 86400000) return hit;
  const kakaoKey = process.env.KAKAO_REST_API_KEY || process.env.NEXT_PUBLIC_KAKAO_REST_KEY || "";
  if (!kakaoKey) return { station: null, school: null };
  const search = async (code: string, radius: number) => {
    const response = await fetch(`https://dapi.kakao.com/v2/local/search/category.json?category_group_code=${code}&x=${lng}&y=${lat}&radius=${radius}&sort=distance&size=15`, {
      headers: { Authorization: `KakaoAK ${kakaoKey}` }, signal: AbortSignal.timeout(5000),
    }).catch(() => null);
    if (!response?.ok) return [] as { place_name: string; distance: string; category_name: string }[];
    return ((await response.json()).documents || []) as { place_name: string; distance: string; category_name: string }[];
  };
  const [stations, schools] = await Promise.all([search("SW8", 3000), search("SC4", 2000)]);
  const s = stations[0];
  // "서울역 1호선" → 역 이름과 노선을 나눈다. 카카오 분류 마지막 단계가 노선명이다.
  const station = s ? { name: s.place_name.split(" ")[0], line: (s.category_name.split(" > ").pop() || "").replace(/^수도권\s*/, ""), distanceM: Number(s.distance) } : null;
  const elementary = schools.find((d) => /초등학교/.test(d.category_name) || /초등학교$/.test(d.place_name));
  const school = elementary ? { name: elementary.place_name, distanceM: Number(elementary.distance) } : null;
  const value = { at: Date.now(), station, school };
  if (infraCache.size > 5000) infraCache.clear();
  infraCache.set(key, value);
  return value;
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const id = params.get("id") || "";
  const lat = Number(params.get("lat")), lng = Number(params.get("lng"));
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !lat || !lng) return NextResponse.json({ error: "lat/lng required" }, { status: 400 });
  const base = { lat, lng };
  const baseFamily = family(params.get("type") || "");

  // 1) 비슷한 정비사업: 상세 자료가 있는 구역 + 통합 원장 사업 (같은 사업은 한 번만)
  const [db, view] = await Promise.all([ledger().catch(() => null), renewalView().catch(() => null)]);
  // 원장 사업 ↔ 상세 자료 구역 연결 (같은 사업을 두 번 비교하지 않도록)
  const siteOf = new Map<string, string>();
  for (const row of Object.values(view?.registry || {})) if (row.site) siteOf.set(row.uid, row.site);
  const selfId = id.startsWith("project:") ? db?.redirects?.[id] || id : undefined;
  const selfSite = selfId ? siteOf.get(selfId) : undefined;
  const detailIds = new Set(REDEVELOPMENT_DATA.map((z) => z.id));
  const zonePeers: (CompareColumn & { score: number })[] = [];
  for (const z of REDEVELOPMENT_DATA) {
    if (z.id === id || z.id === selfSite || !z.lat || !z.lng) continue;
    const d = meters(base, z);
    if (d > 2500 || d < 30) continue;
    zonePeers.push({
      kind: "zone", id: z.id, name: z.name, href: `/redevelopment?zone=${encodeURIComponent(z.id)}`, label: z.type, distanceM: d,
      stage: z.status, stageDate: z.statusDate, units: z.totalUnits || null, generalRatio: z.generalRatio || null,
      areaM2: z.zoneAreaM2 || null, landPricePerPyeong: z.avgLandPricePerPyeongManwon || null, priceDisplay: z.recentTradePriceDisplay && z.recentTradePriceDisplay !== "-" ? z.recentTradePriceDisplay : null,
      lat: z.lat, lng: z.lng, score: d - (family(z.type) === baseFamily ? 800 : 0) - (z.totalUnits ? 200 : 0),
    });
  }
  for (const p of Object.values(db?.projects || {})) {
    const site = siteOf.get(p.id);
    if (!p.point || p.id === id || p.id === selfId || (site && (site === id || detailIds.has(site)))) continue;
    if (CLOSED.test(p.stage)) continue;
    const d = meters(base, p.point);
    if (d > 2500 || d < 30) continue;
    const { status } = normalizeRenewalStage(p.stage);
    zonePeers.push({
      kind: "zone", id: p.id, name: p.name, href: `/redevelopment?zone=${encodeURIComponent(p.id)}`, label: p.type, distanceM: d,
      stage: status || p.stage, stageDate: p.stageDate?.replaceAll("-", "."), lat: p.point.lat, lng: p.point.lng,
      score: d - (family(p.type) === baseFamily ? 800 : 0),
    });
  }
  zonePeers.sort((a, b) => a.score - b.score);
  const pickedZones = zonePeers.filter((z, i, all) => all.findIndex((o) => o.name === z.name) === i).slice(0, 2);

  // 2) 가장 가까운 아파트 (세대수가 너무 작은 나홀로 단지는 뒤로)
  const apts = APARTMENTS_DATA.flatMap((a) => (a.lat && a.lng ? [{ a, d: meters(base, { lat: a.lat, lng: a.lng }) }] : []))
    .filter((x) => x.d <= 2000)
    .sort((x, y) => (x.d + ((x.a.household_count || 0) < 100 ? 600 : 0)) - (y.d + ((y.a.household_count || 0) < 100 ? 600 : 0)));
  const pickedApts = apts.slice(0, 4 - pickedZones.length).map(({ a, d }): CompareColumn => ({
    kind: "apt", id: a.id, name: a.name, href: `/apt/${encodeURIComponent(a.id)}`, label: a.rentalType ? `아파트 · ${a.rentalType}` : "아파트", distanceM: d,
    builtYear: a.built_year ?? null, units: a.household_count || null, areaSqm: a.area_sqm || null, lat: a.lat!, lng: a.lng!, region: a.region,
  }));
  // 아파트가 모자라면 정비구역을 더 채운다.
  const extraZones = pickedApts.length + pickedZones.length < 4 ? zonePeers.filter((z) => !pickedZones.includes(z)).slice(0, 4 - pickedApts.length - pickedZones.length) : [];
  const peers: CompareColumn[] = [...pickedZones, ...extraZones].map(({ score: _s, ...rest }) => { void _s; return rest; })
    .concat(pickedApts);

  // 3) 역·초등학교 (현재 구역 + 비교 대상)
  const infra = await Promise.all([base, ...peers].map((p) => nearestInfra(p.lat, p.lng).catch(() => ({ station: null, school: null }))));
  peers.forEach((p, i) => { p.station = infra[i + 1].station; p.school = infra[i + 1].school; });
  return NextResponse.json({ base: { station: infra[0].station, school: infra[0].school }, peers }, { headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400" } });
}
