export interface Apartment {
  id: string;
  name: string;
  region: string;       // 예: "서울 강남구", "경기 남양주시"
  district: string;     // 예: "대치동", "다산동"
  bjd_code?: string | null; // 법정동 코드
  kapt_code?: string;   // K-apt 단지코드
  road_address?: string | null;
  jibun_address?: string | null;
  price_min: number;    // 만원 (없으면 0)
  price_max: number;    // 만원 (없으면 0)
  avgPrice?: number;     // 만원 (최신 실거래 기준 대표 가격)
  rent_min?: number;    // 만원 (전세 최소)
  rent_max?: number;    // 만원 (전세 최대)
  is_real_price?: boolean;
  isRealPrice?: boolean;
  isRentalOnly?: boolean;
  rentalType?: string;
  jibun?: string;
  area_sqm?: number;
  area_pyeong: number;  // 없으면 33 (기본 33평)
  built_year?: number | null;
  household_count: number; // 없으면 0
  construction?: string;
  parking?: string;
  floor_area_ratio?: string;
  heating?: string;
  school_score: number;   // 없으면 0
  traffic_score: number;  // 없으면 0
  nature_score: number;   // 없으면 0
  tags?: string[];
  image_url?: string;
  station?: string;
  station_dist?: string;
  walk_minutes?: number;
  lat?: number | null;
  lng?: number | null;
  schools?: string[];
  description?: string;
  catalog_source?: "molit_transaction";
  source_entity_count?: number;

  // 호갱노노 지도/슬라이더 필터 지원 메트릭
  far?: number;           // 용적률 (%)
  bcr?: number;           // 건폐율 (%)
  jeonseRatio?: number;   // 전세가율 (%)
  gapPrice?: number;      // 갭가격 (만원)
  rentalBizRatio?: number;// 임대사업율 (%)
  monthlyYield?: number;  // 월세수익률 (%)
  parkingRatio?: number;  // 세대당 주차대수
  hallType?: string;      // 현관구조 (계단식/복도식/혼합식)
  heatingType?: string;   // 난방방식 (지역난방/개별난방/중앙난방)
  // 한강/자연 환경 인접도
  hangang_dist?: string;  // 예: "도보 1분 (80m)", "도보 5분 (350m)"
  hangang_minutes?: number; // 한강까지 도보 분 (1, 3, 5 등)
  is_hangang_view?: boolean; // 영구 한강 조망 가능 여부

  // 국토교통부 공동주택 기본/상세 정보 (K-apt) 정밀 스펙
  dong_count?: number;          // 총 동수 (예: 8개동)
  floor_top?: number;           // 최고층 (예: 25층)
  floor_base?: number;          // 최저/지하층 (예: 지하 2층)
  approval_date?: string;       // 사용승인일 (예: "2016.08.24")
  developer?: string;           // 시행사
  parking_total?: number;       // 총 주차대수 (예: 120대)
  parking_ground?: number;      // 옥외(지상) 주차대수
  parking_underground?: number; // 옥내(지하) 주차대수
  ev_charger_count?: number;    // 전기차 충전기 설치 대수
  heatingFuel?: string;         // 난방연료 (도시가스 / 열병합 / 기름)
  managementType?: string;      // 관리방식 (위탁관리 / 자치관리)
  managementTel?: string;       // 관리사무소 전화번호
  cctvCount?: number;           // 단지 내 CCTV 대수
  elevatorCount?: number;       // 승강기 대수
  school_name?: string;         // 배정 초등학교명 (예: "서울역삼초등학교")
  school_dist?: string;         // 학교까지 거리 및 도보시간 (예: "도보 5분 (340m)")
  facilities?: string[];        // 단지 내 부대복리시설 (피트니스, 경로당, 어린이놀이터, 도서관 등)
  area_distributions?: { label: string; pyeong: number; units: number; ratio: number }[]; // 평형별 세대 구성
}

import masterApartments from "./apartments-master.json";
import apartmentOverrides from "./apartment-overrides.json";
import apartmentFacts from "./apartment-facts.json";
import nearbyPoints from "./nearby-points.json";
import {siteAliases as apartmentIdAliases, transactionSites as molitSourceApartments} from "./transactionSites";

export const APARTMENT_ID_ALIASES: Record<string, string> = {
  ...apartmentIdAliases,
  // 단지명 변경 등으로 동일 지번에 구버전·신버전 K-apt 코드가 중복 등록된 사례 통합
  "kapt-A47186114": "kapt-A47174320", // 구리 인창동 703: 인창동원베네스트 → 인창포레리움아파트
};

const APARTMENT_IDS_BY_CANONICAL_ID: Record<string, string[]> = {};
for (const [aliasId, canonicalId] of Object.entries(APARTMENT_ID_ALIASES)) {
  (APARTMENT_IDS_BY_CANONICAL_ID[canonicalId] ||= []).push(aliasId);
}

export function getCanonicalApartmentId(apartmentId: string): string {
  return APARTMENT_ID_ALIASES[apartmentId] || apartmentId;
}

/** Includes archived source IDs so older R2 transaction rows remain visible on the canonical complex. */
export function getApartmentIdsForCanonicalId(apartmentId: string): string[] {
  const canonicalId = getCanonicalApartmentId(apartmentId);
  return [canonicalId, ...(APARTMENT_IDS_BY_CANONICAL_ID[canonicalId] || [])];
}

/** K-apt에서 확인한 값만 담는다: [사용승인일(YYYYMMDD) 또는 연도, 세대수, 동 수, 최고층]. 0은 모름. */
const VERIFIED_FACTS = apartmentFacts as unknown as Record<string, [number, number, number, number]>;

/**
 * 단지 목록(apartments-master.json)의 세대수·준공연도·주차·시공사·점수·태그 등은 대부분 임의로 채운 값이라
 * (K-apt 대조: 세대수 일치 4,614곳 중 26곳) 확인된 값만 남기고 비운다. 모르는 값은 화면에서 숨긴다.
 */
function keepVerified(raw: Record<string, unknown>): Record<string, unknown> {
  if (!/^(kapt|kakao)-/.test(String(raw.id || ""))) return raw;
  const [use, households, dongs, top] = VERIFIED_FACTS[String(raw.id)] || [0, 0, 0, 0];
  const day = use > 9999 ? String(use) : "";
  return {
    ...raw,
    built_year: use ? Number(String(use).slice(0, 4)) : null,
    approval_date: day ? `${day.slice(0, 4)}.${day.slice(4, 6)}.${day.slice(6, 8)}` : undefined,
    household_count: households,
    dong_count: dongs || undefined,
    floor_top: top || undefined,
    tags: ["공동주택", ...(households >= 1000 ? ["대단지"] : [])],
    floor_base: undefined, construction: undefined, developer: undefined, far: undefined, bcr: undefined, floor_area_ratio: undefined,
    parking: undefined, parkingRatio: undefined, parking_ratio: undefined, parking_total: undefined, parking_ground: undefined, parking_underground: undefined,
    ev_charger_count: undefined, heating: undefined, heatingType: undefined, heatingFuel: undefined, hallType: undefined,
    managementType: undefined, cctvCount: undefined, elevatorCount: undefined, facilities: undefined, area_distributions: undefined,
    walk_minutes: undefined, station: undefined, station_dist: undefined, schools: undefined, school_name: undefined, school_dist: undefined,
    school_score: 0, traffic_score: 0, nature_score: 0, description: undefined,
  };
}

// 단지 데이터 정규화: optional 필드에 안전한 기본값 보장
function normalizeApartment(raw: Record<string, unknown>): Apartment {
  return {
    id: (raw.id as string) || "",
    name: (raw.name as string) || "",
    region: (raw.region as string) || "",
    district: (raw.district as string) || "",
    bjd_code: (raw.bjd_code as string | null) ?? null,
    kapt_code: (raw.kapt_code as string) || undefined,
    road_address: (raw.road_address as string | null) ?? null,
    jibun_address: (raw.jibun_address as string | null) ?? null,
    // ── 가격 (실거래가 없으면 0, 절대 임의 생성 금지) ──
    price_min: (raw.price_min as number) || 0,
    price_max: (raw.price_max as number) || 0,
    avgPrice: (raw.avgPrice as number) || (raw.price_max as number) || (raw.price_min as number) || 0,
    rent_min: (raw.rent_min as number) || 0,
    rent_max: (raw.rent_max as number) || 0,
    is_real_price: (raw.is_real_price as boolean) ?? false,
    isRealPrice: (raw.isRealPrice as boolean) ?? (raw.is_real_price as boolean) ?? false,
    isRentalOnly: (raw.isRentalOnly as boolean) ?? false,
    rentalType: (raw.rentalType as string) || undefined,
    jibun: (raw.jibun as string) || undefined,
    // ── 면적/평형 ──
    area_sqm: (raw.area_sqm as number) || undefined,
    area_pyeong: typeof raw.area_pyeong === "number" ? raw.area_pyeong : 33,
    // ── 준공 / 세대 (K-apt 단지상세 연동 전까지 0으로 초기화) ──
    built_year: (raw.built_year as number | null) ?? null,
    household_count: (raw.household_count as number) || 0,
    // ── 주소·위치 ──
    lat: (raw.lat as number | null) ?? null,
    lng: (raw.lng as number | null) ?? null,
    // ── 선택 필드 passthrough ──
    construction: (raw.construction as string) || undefined,
    parking: (raw.parking as string) || undefined,
    floor_area_ratio: (raw.floor_area_ratio as string) || undefined,
    heating: (raw.heating as string) || undefined,
    school_score: (raw.school_score as number) || 0,
    traffic_score: (raw.traffic_score as number) || 0,
    nature_score: (raw.nature_score as number) || 0,
    // '신축'은 준공 5년 이내만. 원본 태그에는 1990년대 단지에도 '신축'이 붙은 곳이 2천여 곳 있다.
    tags: ((raw.tags as string[]) || undefined)?.filter((tag) =>
      tag !== "신축" || (typeof raw.built_year === "number" && raw.built_year >= new Date().getFullYear() - 5)),
    image_url: (raw.image_url as string) || undefined,
    station: (raw.station as string) || undefined,
    station_dist: (raw.station_dist as string) || undefined,
    walk_minutes: (raw.walk_minutes as number) || undefined,
    schools: (raw.schools as string[]) || undefined,
    description: (raw.description as string) || undefined,
    catalog_source: (raw.catalog_source as Apartment["catalog_source"]) || undefined,
    source_entity_count: (raw.source_entity_count as number) || undefined,
    far: (raw.far as number) || undefined,
    bcr: (raw.bcr as number) || undefined,
    jeonseRatio: (raw.jeonseRatio as number) || undefined,
    gapPrice: (raw.gapPrice as number) || undefined,
    rentalBizRatio: (raw.rentalBizRatio as number) || undefined,
    monthlyYield: (raw.monthlyYield as number) || undefined,
    parkingRatio: (raw.parkingRatio as number) || (raw.parking_ratio as number) || undefined,
    hallType: (raw.hallType as string) || undefined,
    heatingType: (raw.heatingType as string) || undefined,
    hangang_dist: (raw.hangang_dist as string) || undefined,
    hangang_minutes: (raw.hangang_minutes as number) || undefined,
    is_hangang_view: (raw.is_hangang_view as boolean) || undefined,
    dong_count: (raw.dong_count as number) || undefined,
    floor_top: (raw.floor_top as number) || undefined,
    floor_base: (raw.floor_base as number) || undefined,
    approval_date: (raw.approval_date as string) || undefined,
    developer: (raw.developer as string) || undefined,
    parking_total: (raw.parking_total as number) || undefined,
    parking_ground: (raw.parking_ground as number) || undefined,
    parking_underground: (raw.parking_underground as number) || undefined,
    ev_charger_count: (raw.ev_charger_count as number) || undefined,
    heatingFuel: (raw.heatingFuel as string) || undefined,
    managementType: (raw.managementType as string) || undefined,
    managementTel: (raw.managementTel as string) || undefined,
    cctvCount: (raw.cctvCount as number) || undefined,
    elevatorCount: (raw.elevatorCount as number) || undefined,
    school_name: (raw.school_name as string) || undefined,
    school_dist: (raw.school_dist as string) || undefined,
    facilities: (raw.facilities as string[]) || undefined,
    area_distributions: (raw.area_distributions as Apartment["area_distributions"]) || undefined,
  };
}

// 전국 17개 시·도(서울, 경기, 인천, 부산, 대구, 대전, 광주, 울산, 세종 등) 국토교통부 K-apt 기반 공식 마스터 아파트 데이터셋
const RAW_COMBINED_APARTMENTS: Apartment[] = [
  ...(masterApartments as unknown as Record<string, unknown>[]),
  ...(apartmentOverrides as unknown as Record<string, unknown>[]),
  ...(molitSourceApartments as unknown as Record<string, unknown>[]),
]
  .filter((apartment) => !APARTMENT_ID_ALIASES[String(apartment.id || "")])
  .map((apartment) => normalizeApartment(keepVerified(apartment)));

function normalizeDuplicateComplexName(name: string): string {
  let s = (name || "").trim();
  s = s.replace(/\s*\(\s*(?:\d+(?:-\d+)?|\d+동|[A-Za-z]동|[가-하]동)\s*\)\s*$/g, "");
  s = s.replace(/[\s\-_]*(?:\d{1,3}(?:,\d{1,3})*(?:-\d{1,3})?동|[A-Za-z](?:,[A-Za-z])*동|[가-하](?:,[가-하])*동)\s*$/g, "");
  s = s.replace(/(아파트|빌라|타운|맨션|그린|부영|우림|노엘|하이빌|동흥|APT|apt)\s*\d{3}\s*$/g, "$1");
  s = s.replace(/\s+[A-Za-z]\s*$/g, "");
  s = s.replace(/([가-힣])[A-Za-z]$/g, "$1");
  return s
    .replace(/\s+/g, "")
    .replace(/(아파트관리사무소|관리사무소|아파트|주상복합|APT|apt)$/gi, "")
    .toLowerCase();
}

function extractPhaseKey(name: string): string {
  const m1 = (name || "").match(/(\d+)\s*차/);
  const m2 = (name || "").match(/(\d+)\s*단지/);
  return `${m1 ? m1[1] + "차" : ""}|${m2 ? m2[1] + "단지" : ""}`;
}

function approxDistanceMeters(a: Apartment, b: Apartment): number {
  if (!a.lat || !a.lng || !b.lat || !b.lng) return Infinity;
  const R = 6371000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) *
      Math.cos((b.lat * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}

/** 가장 가까운 지하철역·초등학교까지의 직선거리로 역세권·초품아·도보 시간을 채운다 (분당 80m). */
type Point = [string, number, number];
const GRID = 0.02;
function gridOf(points: Point[]) {
  const grid = new Map<string, Point[]>();
  for (const p of points) {
    const key = `${Math.floor(p[1] / GRID)},${Math.floor(p[2] / GRID)}`;
    const cell = grid.get(key);
    if (cell) cell.push(p); else grid.set(key, [p]);
  }
  return grid;
}
const STATION_GRID = gridOf(nearbyPoints.stations as unknown as Point[]);
const SCHOOL_GRID = gridOf(nearbyPoints.elementary as unknown as Point[]);
function nearestPoint(grid: Map<string, Point[]>, lat: number, lng: number, maxM: number): { name: string; m: number } | null {
  const y = Math.floor(lat / GRID), x = Math.floor(lng / GRID), kx = 111320 * Math.cos((lat * Math.PI) / 180);
  let best: { name: string; m: number } | null = null;
  for (let i = y - 1; i <= y + 1; i++) for (let j = x - 1; j <= x + 1; j++) {
    for (const p of grid.get(`${i},${j}`) || []) {
      const m = Math.round(Math.hypot((p[1] - lat) * 111320, (p[2] - lng) * kx));
      if (m <= maxM && (!best || m < best.m)) best = { name: p[0], m };
    }
  }
  return best;
}
const walkMinutesOf = (m: number) => Math.max(1, Math.round(m / 80));
for (const apt of RAW_COMBINED_APARTMENTS) {
  if (!apt.lat || !apt.lng) continue;
  const tags = (apt.tags || []).filter((tag) => tag !== "역세권" && tag !== "초품아");
  const station = nearestPoint(STATION_GRID, apt.lat, apt.lng, 1500);
  if (station) {
    apt.station = station.name;
    apt.walk_minutes = walkMinutesOf(station.m);
    apt.station_dist = `도보 약 ${apt.walk_minutes}분 (${station.m.toLocaleString()}m)`;
    if (station.m <= 640) tags.push("역세권");
  }
  const school = nearestPoint(SCHOOL_GRID, apt.lat, apt.lng, 1500);
  if (school) {
    apt.school_name = school.name;
    apt.school_dist = `도보 약 ${walkMinutesOf(school.m)}분 (${school.m.toLocaleString()}m)`;
    if (school.m <= 300) tags.push("초품아");
  }
  apt.tags = tags;
}

// 1. 지번만 표기된 무명 항목(예: "(640-25)")은 마커에서 제외
const NAMED_COMBINED_APARTMENTS = RAW_COMBINED_APARTMENTS.filter(
  (apt) => !/^\(\d+(-\d+)?\)$/.test((apt.name || "").trim())
);

// 2. 같은 동(읍면동) + 반경 200m 이내의 동별 분리·약칭 중복 단지를 대표 1개로 통합
//    (단, 차수/단지가 다르거나 지번이 다른 두 kapt-* 정식 단지는 분리 유지)
const dongBuckets = new Map<string, Array<{ apt: Apartment; norm: string; phase: string }>>();
for (const apt of NAMED_COMBINED_APARTMENTS) {
  if (!apt.lat || !apt.lng) continue;
  const norm = normalizeDuplicateComplexName(apt.name);
  if (norm.length < 2) continue;
  const key = `${apt.region}|${apt.district}`;
  const list = dongBuckets.get(key) || [];
  list.push({ apt, norm, phase: extractPhaseKey(apt.name) });
  dongBuckets.set(key, list);
}

const runtimeDuplicateIds = new Set<string>();
const complexScore = (x: Apartment) =>
  (x.id.startsWith("kapt-") ? 100000 : 0) +
  (x.household_count || 0) +
  (x.price_min > 0 ? 1000 : 0);

for (const list of dongBuckets.values()) {
  if (list.length < 2) continue;
  list.sort((a, b) => complexScore(b.apt) - complexScore(a.apt));
  for (let i = 0; i < list.length; i++) {
    const owner = list[i];
    if (runtimeDuplicateIds.has(owner.apt.id)) continue;
    for (let j = i + 1; j < list.length; j++) {
      const cand = list[j];
      if (runtimeDuplicateIds.has(cand.apt.id)) continue;
      if (owner.phase !== cand.phase) continue;
      // 서로 다른 지번의 정식 kapt-* 단지는 합치지 않음
      if (
        owner.apt.id.startsWith("kapt-") &&
        cand.apt.id.startsWith("kapt-") &&
        owner.apt.jibun !== cand.apt.jibun
      ) {
        continue;
      }
      const d = approxDistanceMeters(owner.apt, cand.apt);
      if (d > 200) continue;
      const same = owner.norm === cand.norm;
      const prefix =
        d <= 120 &&
        (owner.norm.startsWith(cand.norm) || cand.norm.startsWith(owner.norm));
      const sameAffix =
        d <= 80 &&
        owner.norm.length >= 4 &&
        cand.norm.length >= 4 &&
        Math.abs(owner.norm.length - cand.norm.length) <= 1 &&
        owner.norm.slice(0, 2) === cand.norm.slice(0, 2) &&
        owner.norm.slice(-2) === cand.norm.slice(-2);

      if (same || prefix || sameAffix) {
        const dupId = cand.apt.id;
        runtimeDuplicateIds.add(dupId);
        APARTMENT_ID_ALIASES[dupId] = owner.apt.id;
        (APARTMENT_IDS_BY_CANONICAL_ID[owner.apt.id] ||= []).push(dupId);
      }
    }
  }
}

export const APARTMENTS_DATA: Apartment[] =
  runtimeDuplicateIds.size > 0
    ? NAMED_COMBINED_APARTMENTS.filter((apt) => !runtimeDuplicateIds.has(apt.id))
    : NAMED_COMBINED_APARTMENTS;

// 단지별 가장 밀접한 핵심 특징 1가지 추출 헬퍼 (카드 양식 통일용)
export interface AptHighlightFeature {
  icon: string;
  label: string;
  badge?: string;
  theme: "blue" | "emerald" | "indigo" | "purple" | "rose" | "amber";
}

export function getApartmentHighlightFeature(apt: Apartment): AptHighlightFeature | null {
  // 1. 영구 한강조망 또는 한강 초밀접 (도보 5분 이내)
  if (apt.is_hangang_view) {
    return {
      icon: "🌊",
      label: "영구 한강조망 프리미엄",
      badge: "영구 한강조망",
      theme: "blue",
    };
  }
  if (apt.hangang_minutes && apt.hangang_minutes <= 5) {
    return {
      icon: "🌊",
      label: `한강변 도보 ${apt.hangang_minutes}분`,
      badge: "한강 수변생활권",
      theme: "blue",
    };
  }

  // 2. 하이엔드 랜드마크 단지
  if (apt.tags?.some((t) => /고가랜드마크|하이엔드/.test(t))) {
    const gu = apt.region.split(" ")[1] || apt.district;
    return {
      icon: "💎",
      label: `${gu} 최상위 하이엔드 랜드마크`,
      badge: "하이엔드 랜드마크",
      theme: "purple",
    };
  }

  // 3. 초역세권 (도보 3분 이내로 전철역과 직접 인접한 단지만)
  if (apt.walk_minutes && apt.walk_minutes <= 3 && apt.station) {
    return {
      icon: "🚇",
      label: `${apt.station} 도보 ${apt.walk_minutes}분`,
      badge: `초역세권 (${apt.walk_minutes}분)`,
      theme: "indigo",
    };
  }

  // 4. 초등학교를 품은 아파트 (태그에 '초품아'가 공인된 단지만)
  if (apt.tags?.includes("초품아")) {
    const schoolName = apt.school_name || apt.schools?.[0] || "초등학교";
    return {
      icon: "🏫",
      label: `${schoolName} 품은 단지`,
      badge: "초품아",
      theme: "emerald",
    };
  }

  // 5. 1,500세대 이상 메가 대단지 (압도적 규모)
  if ((apt.household_count ?? 0) >= 1500) {
    return {
      icon: "🏗️",
      label: `${(apt.household_count ?? 0).toLocaleString()}세대 메가 대단지`,
      badge: `${(apt.household_count ?? 0).toLocaleString()}세대 대단지`,
      theme: "purple",
    };
  }

  // 6. 입주 2년 이내의 진짜 신축
  const age = apt.built_year ? new Date().getFullYear() - apt.built_year : 99;
  if (age <= 2 && age >= 0) {
    return {
      icon: "✨",
      label: `${apt.built_year}년 준공 신축 단지`,
      badge: age === 0 ? "올해 신축 입주" : `${age}년차 신축`,
      theme: "amber",
    };
  }

  // 그 외 일반 단지는 억지 특징을 부여하지 않고 미표시 (깔끔한 UI 유지)
  return null;
}
