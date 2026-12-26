import type { Apartment } from "@/lib/apartments";
import type { MarkerPrices } from "@/lib/markerPriceLogic";

/**
 * 지도용 자료를 작게 주고받기 위한 표 형식. 서버와 브라우저가 함께 쓴다(단지 목록 자체는 들어 있지 않다).
 * - 단지: 모든 단지가 같은 값인 항목은 한 번만(same), 나머지는 항목 이름(keys) + 값 줄(rows). 비어 있으면 0.
 * - 가격: 단지마다 [id, 매매, 전세, 월세], 거래 하나는 짧은 숫자 배열.
 */
type Row = Record<string, unknown>;
export type PackedApartments = { same: Row; keys: string[]; rows: unknown[][] };

const walk = (m: number) => `도보 약 ${Math.max(1, Math.round(m / 80))}분 (${m.toLocaleString("en-US")}m)`;
const metersOf = (text: unknown) => Number(String(text).match(/\(([\d,]+)m\)$/)?.[1].replace(/,/g, "") || 0);
const lotAddress = (r: Row) => `${r.region} ${r.district} ${r.jibun}`;
const isEmpty = (v: unknown) => v === undefined || v === null || v === 0 || v === false || v === "" || (Array.isArray(v) && !v.length);

function squeeze(apt: Row): Row {
  const r: Row = {};
  for (const [k, v] of Object.entries(apt)) if (!isEmpty(v)) r[k] = v;
  // 다른 값에서 그대로 나오는 항목은 -1로 줄인다
  for (const k of ["price_max", "avgPrice"]) if (r[k] !== undefined && r[k] === r.price_min) r[k] = -1;
  if (r.rent_max !== undefined && r.rent_max === r.rent_min) r.rent_max = -1;
  if (r.isRealPrice !== undefined && r.isRealPrice === r.is_real_price) r.isRealPrice = -1;
  if (r.jibun_address !== undefined && r.jibun_address === lotAddress(r)) r.jibun_address = -1;
  if (r.built_year !== undefined && String(r.approval_date || "").startsWith(`${r.built_year}.`)) r.built_year = -1;
  const m = metersOf(r.station_dist);
  if (m && walk(m) === r.station_dist) {
    r.station_dist = m;
    if (r.walk_minutes === Math.max(1, Math.round(m / 80))) r.walk_minutes = -1;
  }
  const s = metersOf(r.school_dist);
  if (s && walk(s) === r.school_dist) r.school_dist = s;
  return r;
}

function restore(r: Row): Apartment {
  for (const k of ["price_max", "avgPrice"]) if (r[k] === -1) r[k] = r.price_min;
  if (r.rent_max === -1) r.rent_max = r.rent_min;
  if (r.isRealPrice === -1) r.isRealPrice = r.is_real_price;
  if (r.jibun_address === -1) r.jibun_address = lotAddress(r);
  if (r.built_year === -1) r.built_year = Number(String(r.approval_date).slice(0, 4));
  if (typeof r.station_dist === "number") {
    if (r.walk_minutes === -1) r.walk_minutes = Math.max(1, Math.round(r.station_dist / 80));
    r.station_dist = walk(r.station_dist);
  }
  if (typeof r.school_dist === "number") r.school_dist = walk(r.school_dist);
  return {
    region: "", district: "", price_min: 0, price_max: 0, avgPrice: 0, rent_min: 0, rent_max: 0, area_pyeong: 0,
    built_year: null, household_count: 0, school_score: 0, traffic_score: 0, nature_score: 0, lat: null, lng: null,
    ...r,
  } as unknown as Apartment;
}

export function packApartments(apts: Apartment[]): PackedApartments {
  const list = apts.map((a) => squeeze(a as unknown as Row));
  const same: Row = {}, keys: string[] = [];
  for (const k of new Set(list.flatMap((r) => Object.keys(r)))) {
    const first = JSON.stringify(list[0][k]);
    if (list.length > 1 && first !== undefined && list.every((r) => JSON.stringify(r[k]) === first)) same[k] = list[0][k];
    else keys.push(k);
  }
  return { same, keys, rows: list.map((r) => keys.map((k) => r[k] ?? 0)) };
}

export function unpackApartments({ same, keys, rows }: PackedApartments): Apartment[] {
  return rows.map((row) => {
    const r: Row = { ...same };
    for (let i = 0; i < keys.length; i++) if (row[i] !== 0) r[keys[i]] = row[i];
    return restore(r);
  });
}

export type PackedTrade = [amount: number, areaSqm: number, pyeong: number, yymmdd: number, floor: number | null, count: number, monthlyRent: number, rightsOnly: 0 | 1, houseType: string | 0] | 0;
export type PackedPrice = [id: string, sale?: PackedTrade, jeonse?: PackedTrade, wolse?: PackedTrade];
type Trade = NonNullable<MarkerPrices["sale"]>;

const packTrade = (t: MarkerPrices["sale"] | undefined): PackedTrade => t
  ? [t.amount, t.areaSqm, t.pyeong, Number(String(t.dealDate).replace(/-/g, "").slice(2)), t.floor, t.tradeCount || 0, t.monthlyRent || 0, t.rightsOnly ? 1 : 0, t.houseType || 0]
  : 0;
const unpackTrade = (t: PackedTrade | undefined): Trade | null => {
  if (!t) return null;
  const d = String(t[3]).padStart(6, "0");
  return {
    amount: t[0], areaSqm: t[1], pyeong: t[2], dealDate: `20${d.slice(0, 2)}-${d.slice(2, 4)}-${d.slice(4)}`, floor: t[4], tradeCount: t[5], monthlyRent: t[6],
    ...(t[7] ? { rightsOnly: true } : {}), ...(t[8] ? { houseType: t[8] } : {}),
  } as Trade;
};

/** 거래가 없는 것으로 확인된 단지는 [id]만 남긴다. */
export const packPrice = (id: string, p: MarkerPrices | null): PackedPrice =>
  p && (p.sale || p.jeonse || p.wolse) ? [id, packTrade(p.sale), packTrade(p.jeonse), packTrade(p.wolse)] : [id];
export const unpackPrice = (row: PackedPrice): MarkerPrices | null =>
  row.length > 1 ? { sale: unpackTrade(row[1]), jeonse: unpackTrade(row[2]), wolse: unpackTrade(row[3]) } : null;

/** 시·군·구 한 곳: 파일 이름, 지역 이름, 단지 수, 가격 색인 코드, 단지들이 놓인 범위 */
export type MapRegion = { key: string; name: string; count: number; codes: string[]; box: [south: number, west: number, north: number, east: number] | null };
/** 넓게 볼 때 쓰는 대표 단지: 단지 정보 + 가격 줄 + 칸별 전체 단지 수 [위도 칸, 경도 칸, 수] */
export type MapOverview = { apts: PackedApartments; prices: PackedPrice[]; cells: number[][] };
/** 전체 목록은 이만큼씩 나눠 둔다 (검색할 때만 받는다) */
export const ALL_PARTS = 8;
/** 넓게 볼 때 단지 수를 세는 칸 크기(도) */
export const COUNT_GRID = 0.05;
