/**
 * 찾아줘 올인원(All-in-One) 통합 검색 엔진
 * - 아파트 실거래 데이터
 * - 재개발·재건축 정비사업 구역
 * - 한국부동산원 청약홈 분양 공고
 * - 지역별 명소 / 관광지 / 맛집 / 인프라
 */

import type { Apartment } from "./apartments";
import { formatManwon, isClosedSubscription } from "./searchFormat";
import { REDEVELOPMENT_DATA, RedevelopmentZone } from "./redevelopment";
import masterSubscriptionsRaw from "./subscriptions-master.json";
import { SubscriptionNotice } from "./applyhome";
import { RegionalPlace, getRegionalPlaces } from "./regionalApi";
import { resolveStationOrPlace, getDistanceMeters, hasExplicitPlaceSignal } from "./searchGeoHelper";
import { fetchMarkerPrices, getCachedApartmentMarkerPricesMap, rememberApartmentMarkerPrices, type CachedMarkerPrice } from "./apartmentTransactionsClient";

/** 가격 조건을 대표 실거래가로 확인할 최대 단지 수 (가까운·평점 높은 순). */
const PRICE_LOOKUP_LIMIT = 360;

/**
 * 지도 마커와 같은 R2 대표 실거래가(최근 5년)로 단지별 가격을 가져온다. 브라우저에서만 동작하고,
 * 실패하면 null을 돌려 호출부가 단지 정보의 가격으로 대신 판단하게 한다.
 */
import { BRAND_IN_NAME, filterByRegionWords, searchByName, squashName } from "./aptNameMatch";

export async function lookupDealPrices(apts: Apartment[], dealType: DealType): Promise<Record<string, number> | null> {
  if (typeof window === "undefined" || !apts.length) return null;
  try {
    const prices: Record<string, CachedMarkerPrice | null> = getCachedApartmentMarkerPricesMap(apts.map((a) => a.id));
    const missing = apts.filter((a) => prices[a.id] === undefined);
    const fetched: Record<string, CachedMarkerPrice | null> = {};
    if (missing.length) {
      // 지역 묶음(GET·CDN 캐시) 우선, 지역 인덱스에 없는 단지만 POST로 계산한다.
      const data = await fetchMarkerPrices(missing.map((a) => ({ id: a.id, region: a.region, areaSqm: a.area_sqm || 0 })));
      const resolved = new Set(data.resolvedIds);
      for (const apt of missing) fetched[apt.id] = resolved.has(apt.id) ? data.prices[apt.id] ?? null : null;
    }
    if (Object.keys(fetched).length) rememberApartmentMarkerPrices(fetched);
    const out: Record<string, number> = {};
    for (const apt of apts) {
      const p = prices[apt.id] ?? fetched[apt.id];
      const trade = dealType === "전세" ? p?.jeonse : dealType === "월세" ? p?.wolse : p?.sale;
      if (trade?.amount) out[apt.id] = trade.amount;
    }
    return out;
  } catch {
    return null;
  }
}

export type SearchDomain = "all" | "apt" | "redev" | "subscription" | "regional";

export interface ParsedUnifiedIntent {
  rawQuery: string;
  primaryDomain: SearchDomain;
  detectedDomains: SearchDomain[];
  regionKeyword?: string;
  stationName?: string;
  maxWalkMinutes?: number;
  priceMaxManwon?: number;
  priceMinManwon?: number;
  isPriceUpperBound: boolean;
  isPriceLowerBound: boolean;
  /** 사람이 읽는 가격 해석 (예: "3억대 (3억 ~ 3억 9,999만)") */
  priceLabel?: string;
  /** 가격 조건이 어떤 거래 기준인지 (매매가 기본) */
  dealType: DealType;
  dealTypeExplicit: boolean;
  cleanKeywords: string[];
}

export type DealType = "매매" | "전세" | "월세";

/** 검색 결과가 왜 이렇게 나왔는지 사용자에게 보여주는 설명. */
export interface SearchExplanation {
  focus: { key: string; icon: string; label: string; value: string; note?: string }[];
  funnel: { label: string; count: number; note?: string }[];
  verdict: { tone: "match" | "relaxed" | "empty" | "info"; title: string; message: string };
  suggestions: { label: string; query: string }[];
  /** 조건에는 맞지 않지만 가장 가까운 대안으로 보여주는 단지 */
  alternativeIds: string[];
  /** 가격 판단에 쓴 대표 실거래가 (만원) */
  priceById: Record<string, number>;
  priceSource: "실거래" | "단지 정보" | null;
  /** 결과 중 눈여겨볼 단지 (가장 가까운·가장 저렴한·가장 새 단지 등) */
  highlights?: { icon: string; label: string; id: string; name: string; detail: string }[];
}

export interface UnifiedSearchOutput {
  intent: ParsedUnifiedIntent;
  explanation: SearchExplanation;
  summaryTitle: string;
  summaryBadge: string;
  apartments: Apartment[];
  redevZones: RedevelopmentZone[];
  subscriptions: SubscriptionNotice[];
  regionalPlaces: RegionalPlace[];
  /** 특정 단지 이름으로 찾은 검색인지. 이때 첫 번째 아파트가 찾던 단지다. */
  complexIntent: boolean;
  /** 지도가 보여 줄 위치 (찾은 단지 → 역·장소 → 첫 번째 단지 순) */
  center: { lat: number; lng: number } | null;
  counts: {
    total: number;
    apt: number;
    redev: number;
    subscription: number;
    regional: number;
  };
}

// 금액 파싱 헬퍼 (예: "10억", "6억 이내", "5천만" -> 만원 단위 변환)
function extractPriceConditions(query: string): { priceMaxManwon?: number; priceMinManwon?: number; isPriceUpperBound: boolean; isPriceLowerBound: boolean; priceLabel?: string } {
  // "3억대" = 3억 이상 4억 미만, "3~4억" / "3억~4억" = 범위
  const band = query.match(/(\d+(?:\.\d+)?)\s*억\s*대/);
  if (band) {
    const min = Math.round(parseFloat(band[1]) * 10000), max = min + 9999;
    return { priceMinManwon: min, priceMaxManwon: max, isPriceUpperBound: true, isPriceLowerBound: true, priceLabel: `${band[1]}억대 (${formatManwon(min)} ~ ${formatManwon(max)})` };
  }
  const range = query.match(/(\d+(?:\.\d+)?)\s*(?:억)?\s*[~\-]\s*(\d+(?:\.\d+)?)\s*억/);
  if (range) {
    const min = Math.round(parseFloat(range[1]) * 10000), max = Math.round(parseFloat(range[2]) * 10000);
    if (max > min) return { priceMinManwon: min, priceMaxManwon: max, isPriceUpperBound: true, isPriceLowerBound: true, priceLabel: `${formatManwon(min)} ~ ${formatManwon(max)}` };
  }
  let priceMaxManwon: number | undefined;
  let priceMinManwon: number | undefined;
  let isPriceUpperBound = false;
  let isPriceLowerBound = false;

  // "10억 이내", "6억 이하", "6억 밑으로", "10억 안으로"
  const upperMatch = query.match(/(\d+(?:\.\d+)?)\s*억\s*(?:(\d+)\s*천)?\s*(?:원)?\s*(이내|이하|미만|안으로|밑으로)/i);
  if (upperMatch) {
    const uk = parseFloat(upperMatch[1]);
    const cheon = upperMatch[2] ? parseInt(upperMatch[2], 10) : 0;
    priceMaxManwon = Math.round(uk * 10000 + cheon * 1000);
    isPriceUpperBound = true;
  }

  // "10억 이상", "10억 초과", "10억 넘는"
  const lowerMatch = query.match(/(\d+(?:\.\d+)?)\s*억\s*(?:(\d+)\s*천)?\s*(?:원)?\s*(이상|초과|위로|넘는)/i);
  if (lowerMatch) {
    const uk = parseFloat(lowerMatch[1]);
    const cheon = lowerMatch[2] ? parseInt(lowerMatch[2], 10) : 0;
    priceMinManwon = Math.round(uk * 10000 + cheon * 1000);
    isPriceLowerBound = true;
  }

  // 단독 "10억", "6억원" (투자비 10억, 분양가 6억 등)
  if (!upperMatch && !lowerMatch) {
    const singleMatch = query.match(/(?:투자비|투자금|예산|분양가|금액|가격)?\s*(\d+(?:\.\d+)?)\s*억\s*(?:(\d+)\s*천)?\s*(?:원|대)?/i);
    if (singleMatch) {
      const uk = parseFloat(singleMatch[1]);
      const cheon = singleMatch[2] ? parseInt(singleMatch[2], 10) : 0;
      const target = Math.round(uk * 10000 + cheon * 1000);
      // 투자비나 분양가 질문인 경우 대개 해당 금액 이하(상한선) 의미
      priceMaxManwon = target;
      isPriceUpperBound = true;
    }
  }

  const priceLabel = priceMinManwon && priceMaxManwon ? `${formatManwon(priceMinManwon)} ~ ${formatManwon(priceMaxManwon)}`
    : priceMaxManwon ? `${formatManwon(priceMaxManwon)} 이하` : priceMinManwon ? `${formatManwon(priceMinManwon)} 이상` : undefined;
  return { priceMaxManwon, priceMinManwon, isPriceUpperBound, isPriceLowerBound, priceLabel };
}

// 도보 시간 파싱
function extractWalkMinutes(query: string): number | undefined {
  const match = query.match(/(?:도보\s*)?(\d+)\s*분(?:\s*거리|\s*이내|\s*안|\s*소요)?/i);
  if (match) return parseInt(match[1], 10);
  if (/초역세권/i.test(query)) return 4;
  if (/역세권|역근처/i.test(query)) return 8;
  return undefined;
}

// 지역 키워드 후보군
const MAJOR_REGIONS = [
  "서울", "경기", "인천", "부산", "대구", "대전", "광주", "울산", "세종", "강원", "충북", "충남", "전북", "전남", "경북", "경남", "제주",
  "구리", "양평", "남양주", "수원", "성남", "판교", "분당", "용인", "화성", "동탄", "하남", "일산", "고양", "평택", "안양", "부천", "광명", "과천",
  "강남", "서초", "송파", "잠실", "용산", "마포", "성동", "노원", "영등포", "여의도", "강동", "동작", "양천", "목동", "성북", "장위", "은평", "북아현", "한남", "성수",
  "해운대", "수영", "수성", "유성", "송도", "청라", "검단",
  "다산", "별내", "진접", "위례", "광교", "운정", "미사", "마곡"
];

/** MAJOR_REGIONS 앞쪽 17개는 시·도 */
const SIDO_COUNT = 17;

export function parseUnifiedQuery(rawQuery: string): ParsedUnifiedIntent {
  const q = rawQuery.trim();
  const detectedDomains: SearchDomain[] = [];

  // 도메인 감지
  const isRedev = /재개발|재건축|정비사업|정비구역|조합|모아타운|신통기획|신속통합|사업시행|관리처분|프리미엄|물건/i.test(q);
  const isSub = /청약|분양|분양가|분양정보|특공|특별공급|1순위|2순위|무순위|줍줍|당첨|모델하우스/i.test(q);
  const isRegional = /가야하는|가볼만한|꼭\s*가야|명소|관광|맛집|식당|카페|여행|핫플|볼거리|나들이|추천해/i.test(q);
  const isApt = /아파트|단지|역세권|실거래|전세|매매가|초품아|도보/i.test(q);

  if (isRedev) detectedDomains.push("redev");
  if (isSub) detectedDomains.push("subscription");
  if (isRegional) detectedDomains.push("regional");
  if (isApt) detectedDomains.push("apt");

  // 주 도메인(Primary Domain) 결정
  let primaryDomain: SearchDomain = "all";
  if (isRedev && !isSub && !isRegional && !isApt) primaryDomain = "redev";
  else if (isSub && !isRedev && !isRegional) primaryDomain = "subscription";
  else if (isRegional && !isRedev && !isSub) primaryDomain = "regional";
  else if (isApt && !isRedev && !isSub && !isRegional) primaryDomain = "apt";
  else if (detectedDomains.length === 1) primaryDomain = detectedDomains[0];

  // 지역명 감지
  let regionKeyword: string | undefined;
  // "경기도 양평"처럼 시·도와 시·군·구가 함께 있으면 더 좁은 쪽(양평)을 쓴다
  const regionHits = MAJOR_REGIONS.filter((reg) => q.includes(reg));
  regionKeyword = regionHits.find((reg) => MAJOR_REGIONS.indexOf(reg) >= SIDO_COUNT) || regionHits[0];

  // 역 이름 감지
  let stationName: string | undefined;
  const stationMatch = q.match(/([가-힣]{2,8}역)/);
  if (stationMatch) {
    stationName = stationMatch[1];
  }

  const { priceMaxManwon, priceMinManwon, isPriceUpperBound, isPriceLowerBound, priceLabel } = extractPriceConditions(q);
  const dealType: DealType = /월세/.test(q) ? "월세" : /전세/.test(q) ? "전세" : "매매";
  const dealTypeExplicit = /매매|전세|월세/.test(q);
  const maxWalkMinutes = extractWalkMinutes(q);

  // 불용어 정제 후 핵심 키워드
  const cleanTokens = q
    .replace(/(?:매매|전세|월세)\s*(?:가능한|가능)|가능한/g, " ")
    .replace(/(\d+(?:\.\d+)?)\s*(?:억)?\s*[~\-]\s*(?=\d)/g, " ")
    .replace(/(?:투자비|투자금|분양가|매매가|전세가|도보|거리|이내|이하|이상|미만|초과|안으로|밑으로)/g, " ")
    .replace(/(\d+(?:\.\d+)?)\s*억\s*(?:(\d+)\s*천)?\s*(?:대|원)?/g, " ")
    .replace(/매매|전세|월세/g, " ")
    .replace(/(?:\d+)\s*분/g, " ")
    .replace(/(아파트|재개발|청약|분양|분양정보|물건|지역정보|추천해줘|추천|찾아줘|있는|곳들|곳|어디)/g, " ")
    .split(/\s+/)
    // 한 글자 조사는 떼지 않는다 ("자이"의 "이", "더샵센텀파크로"의 "로"처럼 단지 이름을 망가뜨린다)
    .map((w) => w.replace(/(에서|으로|이랑|하고|에게|부터|까지|에는)$/, "").trim())
    .filter((w) => w.length >= 2);

  return {
    rawQuery: q,
    primaryDomain,
    detectedDomains,
    regionKeyword,
    stationName,
    maxWalkMinutes,
    priceMaxManwon,
    priceMinManwon,
    isPriceUpperBound,
    isPriceLowerBound,
    priceLabel,
    dealType,
    dealTypeExplicit,
    cleanKeywords: Array.from(new Set(cleanTokens)),
  };
}

/** 주소에서 시·도·시군구 부분만 (예: "서울특별시 영등포구 양평동5가 1" → "서울특별시 영등포구") */
function adminAreaOf(address: string): string {
  const tokens = String(address || "").split(/\s+/);
  const out: string[] = [];
  for (const token of tokens) {
    if (/(특별시|광역시|특별자치시|특별자치도|도|시|군|구)$/.test(token)) out.push(token);
    else if (out.length > 0) break;
  }
  return out.join(" ");
}

/** "경기 화성동탄구", "경기도 화성시 동탄구"처럼 표기가 달라도 같은 시·군·구인지 비교하기 위한 값 */
const areaKey = (region: string) => {
  const [sido = "", ...rest] = region.replace(/특별자치시|특별자치도|특별시|광역시/g, "").split(/\s+/).filter(Boolean);
  const short: Record<string, string> = { 충청북: "충북", 충청북도: "충북", 충청남도: "충남", 전라북도: "전북", 전라남도: "전남", 경상북도: "경북", 경상남도: "경남", 경기도: "경기", 강원도: "강원", 제주도: "제주" };
  return { sido: short[sido] || sido, rest: rest.join("").replace(/[시군구]/g, "") };
};
const sameArea = (a: string, b: string) => {
  const x = areaKey(a), y = areaKey(b);
  return x.sido === y.sido && (!x.rest || !y.rest || x.rest.startsWith(y.rest) || y.rest.startsWith(x.rest));
};

/** apartments: 전국 단지 목록. 화면에서는 loadAllApartments()로 받아 넘긴다. */
export async function executeUnifiedSearch(rawQuery: string, apartments: Apartment[]): Promise<UnifiedSearchOutput> {
  const intent = parseUnifiedQuery(rawQuery);
  const { regionKeyword, stationName, maxWalkMinutes, priceMaxManwon, priceMinManwon } = intent;
  // 지역명은 위치 조건으로 따로 쓰므로 단지명 키워드에서는 뺀다 ("양평 우방아이유쉘" → 키워드 "우방아이유쉘")
  const cleanKeywords = intent.cleanKeywords.filter((k) => k !== regionKeyword);
  // "양평"처럼 시·군·구 이름이면 시·군·구로만 찾는다. 같은 이름의 동(서울 영등포구 양평동)은 섞지 않는다.
  // 시·군·구 이름이 아닌 생활권 이름(잠실·여의도·목동 등)만 동 이름으로 찾는다.
  const regionIsAdmin = Boolean(regionKeyword) && apartments.some((apt) => apt.region.includes(regionKeyword!));
  const inRegion = (adminArea: string, dong: string) => {
    if (!regionKeyword) return true;
    return regionIsAdmin ? adminArea.includes(regionKeyword) : dong.startsWith(regionKeyword);
  };

  // 1. 🏢 아파트 검색
  // 위치(역·장소 반경 또는 지역명) → 가격(대표 실거래가) 순서로 좁히고, 각 단계의 개수를 설명에 남긴다.
  const aptPool = apartments;
  const hasPrice = Boolean(priceMaxManwon || priceMinManwon);
  // 지역명만 있으면(예: "해운대 84 대단지") 지점 반경이 아니라 그 지역 전체에서 찾는다.
  // 단지 이름이 들어 있으면 이름이 맞는 단지를 가장 먼저 찾는다
  const named = searchByName(rawQuery, aptPool);
  const nameHits = named.matches?.length ? named.matches : null;
  // 특정 단지를 찾는 검색이면 역 반경·지역 전체로 넓히지 않고, 다른 항목도 그 단지와 관련된 것만 보여 준다
  const complexIntent = Boolean(nameHits) && named.specific;
  if (complexIntent) { intent.stationName = undefined; intent.maxWalkMinutes = undefined; }
  const nameKey = squashName(named.nameWords.join(""));
  const hitRegions = complexIntent ? Array.from(new Set(nameHits!.map((a) => a.region))) : [];
  const aboutComplex = (name: string, area: string) => {
    const n = squashName(name);
    return (n.includes(nameKey) || (n.length >= 4 && nameKey.includes(n))) && hitRegions.some((region) => sameArea(region, area));
  };
  const wantsRedev = intent.detectedDomains.includes("redev"), wantsSubs = intent.detectedDomains.includes("subscription");
  // 아파트 이름을 적었는데 그런 단지가 없으면, 지역을 적지 않았어도 못 찾았다고 알린다
  const missingName = named.matches && !named.matches.length && !intent.detectedDomains.includes("regional") && (named.regionWords.length || BRAND_IN_NAME.test(nameKey) || /(아파트|단지)$/.test(rawQuery.trim())) ? named.nameWords.join(" ") : "";
  const preferRegion = Boolean(nameHits) || Boolean(regionKeyword || named.regionWords.length) && !intent.stationName && !hasExplicitPlaceSignal(rawQuery);
  const placeLoc = preferRegion ? null : await resolveStationOrPlace(stationName || rawQuery);
  const walkLimit = maxWalkMinutes || 15;
  const baseRadius = walkLimit * 80 + 200; // 기본 15분 기준 1,400m

  const locateNear = (meters: number): Apartment[] => {
    if (!placeLoc) return [];
    const rows: Apartment[] = [];
    for (const apt of aptPool) {
      if (!apt.lat || !apt.lng) continue;
      const dist = getDistanceMeters(placeLoc.lat, placeLoc.lng, apt.lat, apt.lng);
      if (dist > meters) continue;
      const walkMin = Math.round(dist / 80);
      rows.push({ ...apt, walk_minutes: walkMin, station: placeLoc.name, station_dist: `${placeLoc.name} 도보 ${walkMin}분 (${dist}m)` });
    }
    return rows.sort((a, b) => (a.walk_minutes || 99) - (b.walk_minutes || 99));
  };
  const locateByRegion = (): Apartment[] => (named.regionWords.length ? filterByRegionWords(aptPool, named.regionWords) : aptPool).filter((apt) => {
    if (!named.regionWords.length && !inRegion(apt.region, apt.district)) return false;
    if (maxWalkMinutes && (apt.walk_minutes || 99) > maxWalkMinutes) return false;
    return true;
  }).filter((apt) => !/초품아/.test(rawQuery) || apt.tags?.includes("초품아"))
    // 거래가 있는 단지, 큰 단지부터
    .sort((a, b) => Number((b.price_min || 0) > 0) - Number((a.price_min || 0) > 0) || (b.household_count || 0) - (a.household_count || 0));

  // 키워드 처리
  // - 지역이 있으면: 키워드가 그 지역 단지 이름에 들어 있을 때만 그 단지로 좁힌다 ("양평 우방아이유쉘").
  //   이름에 맞는 단지가 없으면(예: "해운대 84 대단지") 지역 전체를 그대로 둔다.
  // - 지역이 없으면: 예전처럼 단지명·지역·태그에 키워드가 들어간 단지만 남긴다.
  const narrowByKeyword = (rows: Apartment[]): Apartment[] => {
    // 지역 이름만 적은 검색("중구 아파트")에서 그 글자가 이름에 든 단지만 남기지 않는다
    if (cleanKeywords.length === 0 || (named.regionWords.length && !named.nameWords.length)) return rows;
    const keys = cleanKeywords.map((k) => k.toLowerCase().replace(/\s+/g, ""));
    const squash = (text: string) => text.toLowerCase().replace(/\s+/g, "");
    if (regionKeyword || named.regionWords.length) {
      const byName = rows.filter((a) => keys.some((k) => squash(a.name).includes(k)));
      return byName.length > 0 ? byName : rows;
    }
    return rows.filter((a) => {
      const text = squash(`${a.name} ${a.region} ${a.district} ${a.tags?.join(" ") || ""}`);
      return keys.some((k) => text.includes(k));
    });
  };

  let radius = baseRadius;
  let radiusExpanded = false;
  let located = placeLoc ? locateNear(radius) : [];
  if (placeLoc && located.length < 3) { radius = 2500; radiusExpanded = true; located = locateNear(radius); }
  const usedPlace = located.length > 0;
  if (!usedPlace) located = nameHits || narrowByKeyword(locateByRegion());

  let matchedApts: Apartment[] = located;
  let priceChecked = 0, withPrice = 0;
  let priceSource: SearchExplanation["priceSource"] = null;
  const priceById: Record<string, number> = {};
  let alternativeIds: string[] = [];
  let cheapest: { apt: Apartment; price: number } | null = null;
  let priciest: { apt: Apartment; price: number } | null = null;
  const inRange = (price: number) => (!priceMinManwon || price >= priceMinManwon) && (!priceMaxManwon || price <= priceMaxManwon);
  const gap = (price: number) => (priceMinManwon && price < priceMinManwon ? priceMinManwon - price : priceMaxManwon && price > priceMaxManwon ? price - priceMaxManwon : 0);

  const applyPrice = async (rows: Apartment[]) => {
    const targets = rows.slice(0, PRICE_LOOKUP_LIMIT);
    const live = await lookupDealPrices(targets, intent.dealType);
    priceSource = live ? "실거래" : "단지 정보";
    priceChecked = targets.length;
    const priced: { apt: Apartment; price: number }[] = [];
    for (const apt of targets) {
      const price = live ? live[apt.id] : intent.dealType === "매매" ? apt.price_min || 0 : 0;
      if (price && price > 0) { priced.push({ apt, price }); priceById[apt.id] = price; }
    }
    withPrice = priced.length;
    cheapest = priced.reduce<typeof cheapest>((m, x) => (!m || x.price < m.price ? x : m), null);
    priciest = priced.reduce<typeof priciest>((m, x) => (!m || x.price > m.price ? x : m), null);
    return priced;
  };

  let priceMatches = 0;
  if (hasPrice) {
    let priced = await applyPrice(located);
    let matches = priced.filter((x) => inRange(x.price));
    // 역·장소 반경에서 가격까지 맞는 단지가 3곳 미만이면 2.5km로 한 번 넓힌다.
    if (usedPlace && !radiusExpanded && matches.length < 3) {
      const wider = locateNear(2500);
      if (wider.length > located.length) {
        radius = 2500; radiusExpanded = true; located = wider;
        priced = await applyPrice(located); matches = priced.filter((x) => inRange(x.price));
      }
    }
    priceMatches = matches.length;
    matchedApts = matches.map((x) => x.apt);
    if (matches.length < 3) {
      // 조건에 맞는 단지가 없거나 적으면, 가격이 가장 가까운 단지를 '대안'으로 덧붙인다 (가격 정보가 없는 단지는 제외).
      const alternatives = priced.filter((x) => !inRange(x.price)).sort((a, b) => gap(a.price) - gap(b.price)).slice(0, 6 - Math.min(matches.length, 3));
      alternativeIds = alternatives.map((x) => x.apt.id);
      matchedApts = [...matchedApts, ...alternatives.map((x) => x.apt)];
    }
  }

  // 2. 🔨 재개발·정비사업 검색
  const redevPool = (REDEVELOPMENT_DATA || []) as RedevelopmentZone[];
  const matchedRedev = redevPool.filter((zone) => {
    if (complexIntent && !wantsRedev) return aboutComplex(zone.name, `${zone.region} ${zone.district}`);
    // 1) 지역 매칭
    if (regionKeyword) {
      const rMatch = regionIsAdmin
        ? `${zone.region} ${zone.district} ${adminAreaOf(zone.address)}`.includes(regionKeyword)
        : zone.address.includes(regionKeyword) || zone.name.includes(regionKeyword);
      if (!rMatch) return false;
    }

    // 2) 투자금 / 가격 조건 매칭 (예: 10억 이하로 진행 가능한 물건)
    if (priceMaxManwon) {
      // 구역 내 최소 투자금 또는 실거래가 검사
      let minInv = 0;
      if (zone.minInvestmentDisplay) {
        const num = parseFloat(zone.minInvestmentDisplay.replace(/[^0-9.]/g, ""));
        if (!isNaN(num)) minInv = Math.round(num * 10000);
      } else if (zone.calcMetrics?.unionPrice59Manwon) {
        minInv = zone.calcMetrics.unionPrice59Manwon;
      } else if (zone.transactions && zone.transactions.length > 0) {
        minInv = Math.min(...zone.transactions.map((t) => t.tradePriceManwon));
      }

      // 최소 투자금이 상한을 초과하면 제외 (상한 10억인데 최저가 12억이면 불가)
      if (minInv > 0 && minInv > priceMaxManwon * 1.1) {
        return false;
      }
    }

    // 3) 키워드 매칭
    if (cleanKeywords.length > 0) {
      const text = `${zone.name} ${zone.type} ${zone.status} ${zone.builder} ${zone.region} ${zone.district}`.toLowerCase();
      const hasMatch = cleanKeywords.some((k) => text.includes(k.toLowerCase()));
      if (!hasMatch && !regionKeyword) return false;
    }

    return true;
  });

  // 사업 단계 빠른 순 및 세대수 큰 순 정렬
  matchedRedev.sort((a, b) => (b.totalUnits || 0) - (a.totalUnits || 0));

  // 3. 🏗️ 분양·청약 공고 검색
  const subPool = (masterSubscriptionsRaw as unknown as SubscriptionNotice[]) || [];
  const rawClean = rawQuery.replace(/\s+/g, "").toLowerCase();

  const matchedSubs = subPool.filter((notice) => {
    if (complexIntent && !wantsSubs) return aboutComplex(notice.name, adminAreaOf(notice.address) || notice.region);
    // 1) 지역 매칭
    if (regionKeyword) {
      const rMatch = regionIsAdmin
        ? `${notice.region} ${adminAreaOf(notice.address)}`.includes(regionKeyword)
        : notice.address.includes(regionKeyword) || notice.name.includes(regionKeyword);
      if (!rMatch) return false;
    }

    // 2) 분양가 조건 매칭 (예: 6억 이내)
    if (priceMaxManwon) {
      const minPrice = notice.minPriceManwon || 0;
      // 최저 분양가가 상한을 넘으면 제외 (예: 최저 7억인데 6억 이내 조건이면 제외)
      if (minPrice > 0 && minPrice > priceMaxManwon) {
        return false;
      }
    }

    // 3) 전체 검색어 및 키워드 매칭 (띄어쓰기 무관 통합 검색)
    const fullText = `${notice.name} ${notice.detailType} ${notice.type} ${notice.company || ""} ${notice.address} ${notice.region}`.toLowerCase();
    const fullTextNoSpace = fullText.replace(/\s+/g, "");

    if (rawClean && fullTextNoSpace.includes(rawClean)) {
      return true;
    }

    if (cleanKeywords.length > 0) {
      const hasMatch = cleanKeywords.some((k) => {
        const kLower = k.toLowerCase();
        return fullText.includes(kLower) || fullTextNoSpace.includes(kLower.replace(/\s+/g, ""));
      });
      if (!hasMatch && !regionKeyword) return false;
    }

    return true;
  });

  // 청약접수중 > 접수예정 > 마감 순 정렬
  matchedSubs.sort((a, b) => {
    const statusWeight = (s: string) => {
      if (s === "청약접수중") return 4;
      if (s === "접수예정") return 3;
      if (s === "마감/발표대기") return 2;
      return 1;
    };
    return statusWeight(b.status) - statusWeight(a.status);
  });

  // 4. 📍 지역정보 (명소 / 가볼만한 곳 / 맛집) 검색
  let matchedRegional: RegionalPlace[] = [];
  try {
    const targetRegionForApi = regionKeyword || "서울";
    const keywordForApi = cleanKeywords.join(" ") || (intent.primaryDomain === "regional" ? "관광 명소" : "");
    // 지역도 없고 장소를 찾는 말도 아니면(예: 단지 이름만) 엉뚱한 서울 명소를 붙이지 않는다
    const wantsPlaces = (Boolean(regionKeyword) && !complexIntent && !missingName) || intent.detectedDomains.includes("regional");
    const places = !wantsPlaces ? [] : await getRegionalPlaces(targetRegionForApi, "all", keywordForApi);
    if (places && places.length > 0) {
      matchedRegional = places;
    }
  } catch (err) {
    console.error("Failed to fetch regional places in unified search:", err);
  }

  // 🧭 검색 해석·결과 사유
  const explanation = buildExplanation({
    intent, placeName: usedPlace ? placeLoc?.name : undefined, radius, radiusExpanded, baseRadius,
    locatedCount: located.length, hasPrice, priceChecked, withPrice, priceMatches, alternativeIds, priceById, priceSource,
    cheapest, priciest, sampleDistrict: located[0]?.region, counts: { redev: matchedRedev.length, subscription: matchedSubs.length, regional: matchedRegional.length },
  });

  if (complexIntent) {
    const first = nameHits![0], same = nameHits!.filter((a) => squashName(a.name) === squashName(first.name));
    explanation.focus = [
      { key: "name", icon: "🏢", label: "찾은 단지", value: first.name, note: `${first.region} ${first.district}` },
      ...explanation.focus.filter((f) => f.key === "price"),
    ];
    if (named.similar && !hasPrice) {
      explanation.funnel = [];
      explanation.verdict = {
        tone: "relaxed",
        title: `"${rawQuery.trim()}" 이름과 똑같은 단지는 없어요`,
        message: `이름이 똑같은 단지는 없어서, 이름과 지역이 가장 비슷한 단지${nameHits!.length > 1 ? ` ${nameHits!.length}곳을` : "를"} 보여드려요. 찾는 단지가 맞는지 주소를 확인해 주세요.`,
      };
    } else if (!hasPrice) {
      explanation.funnel = [];
      explanation.verdict = {
        tone: "match",
        title: nameHits!.length === 1 ? `${first.name} 단지를 찾았어요` : `이름이 맞는 단지 ${nameHits!.length.toLocaleString()}곳을 찾았어요`,
        message: same.length > 1 ? `이름이 같은 단지가 ${same.length}곳 있어요. 지역(${same.slice(0, 4).map((a) => a.region).join(", ")})을 확인해 주세요.` : nameHits!.length === 1 ? `${first.region} ${first.district}에 있는 단지예요.` : "이름이 가장 비슷한 단지부터 보여드려요.",
      };
    }
  }
  if (missingName) explanation.verdict = { ...explanation.verdict, tone: "relaxed", message: `"${missingName}" 이름의 단지는 찾지 못했어요. ${named.regionWords.length ? `${named.regionWords.join(" ")} 지역 단지를 대신 보여드려요. ` : ""}${explanation.verdict.message}` };

  // 요약 타이틀 및 뱃지 생성
  let summaryTitle = "";
  let summaryBadge = "통합 검색";

  if (intent.primaryDomain === "redev") {
    summaryBadge = "🔨 재개발·정비사업";
    summaryTitle = `${regionKeyword || "전국"} ${priceMaxManwon ? `${(priceMaxManwon / 10000).toFixed(1)}억 이하 ` : ""}추천 정비구역`;
  } else if (intent.primaryDomain === "subscription") {
    summaryBadge = "🏗️ 분양·청약 정보";
    summaryTitle = `${regionKeyword || "전국"} ${priceMaxManwon ? `분양가 ${(priceMaxManwon / 10000).toFixed(1)}억 이내 ` : ""}청약 공고`;
  } else if (intent.primaryDomain === "regional") {
    summaryBadge = "📍 지역 명소·추천";
    summaryTitle = `${regionKeyword || "지역"} 꼭 가봐야 할 추천 명소 및 인프라`;
  } else if (intent.primaryDomain === "apt") {
    summaryBadge = "🏢 아파트 실거래";
    summaryTitle = `${(usedPlace ? placeLoc?.name : undefined) || stationName || regionKeyword || "추천"} ${maxWalkMinutes ? `도보 ${maxWalkMinutes}분 ` : ""}${hasPrice ? `${intent.dealType} ${intent.priceLabel?.split(" (")[0]} ` : ""}아파트 단지`;
  } else {
    summaryBadge = "🌟 올인원 통합 결과";
    summaryTitle = `"${rawQuery}" 관련 부동산·지역 종합 검색 결과`;
  }
  if (complexIntent && !wantsRedev && !wantsSubs) {
    summaryBadge = "🏢 아파트 단지";
    summaryTitle = nameHits!.length === 1 && !named.similar ? nameHits![0].name : `"${rawQuery}" 단지 검색 결과`;
  }
  const located0 = matchedApts.find((a) => a.lat && a.lng);
  const center = !complexIntent && usedPlace && placeLoc ? { lat: placeLoc.lat, lng: placeLoc.lng } : located0 ? { lat: located0.lat!, lng: located0.lng! } : null;

  return {
    intent,
    explanation,
    summaryTitle,
    summaryBadge,
    apartments: matchedApts,
    redevZones: matchedRedev,
    subscriptions: matchedSubs,
    regionalPlaces: matchedRegional,
    complexIntent,
    center,
    counts: {
      total: matchedApts.length + matchedRedev.length + matchedSubs.length + matchedRegional.length,
      apt: matchedApts.length,
      redev: matchedRedev.length,
      subscription: matchedSubs.length,
      regional: matchedRegional.length,
    },
  };
}

type ExplainInput = {
  intent: ParsedUnifiedIntent; placeName?: string; radius: number; radiusExpanded: boolean; baseRadius: number;
  locatedCount: number; hasPrice: boolean; priceChecked: number; withPrice: number; priceMatches: number;
  alternativeIds: string[]; priceById: Record<string, number>; priceSource: SearchExplanation["priceSource"];
  cheapest: { apt: Apartment; price: number } | null; priciest: { apt: Apartment; price: number } | null;
  sampleDistrict?: string; counts: { redev: number; subscription: number; regional: number };
};

const km = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1)}km` : `${m}m`);

function buildExplanation(x: ExplainInput): SearchExplanation {
  const { intent } = x;
  const focus: SearchExplanation["focus"] = [];
  const where = x.placeName ? `${x.placeName}${/역$/.test(x.placeName) ? "" : " 일대"} 반경 ${km(x.radius)}` : intent.regionKeyword ? `${intent.regionKeyword} 지역` : "전국 (지역 지정 없음)";
  focus.push({ key: "where", icon: "📍", label: "위치", value: where, note: x.placeName && x.radiusExpanded ? `${km(x.baseRadius)} 안에서 충분히 찾지 못해 넓혔어요` : x.placeName ? "도보 약 15분 거리 기준" : undefined });
  if (x.hasPrice) focus.push({ key: "price", icon: "💰", label: "가격", value: `${intent.dealType} ${intent.priceLabel?.split(" (")[0] || ""}`.trim(), note: [intent.priceLabel?.match(/\((.+)\)/)?.[1], intent.dealTypeExplicit ? "" : "거래 유형이 없어 매매로 봤어요", "최근 5년 대표 실거래가 기준"].filter(Boolean).join(" · ") });
  if (intent.maxWalkMinutes) focus.push({ key: "walk", icon: "🚶", label: "도보", value: `${intent.maxWalkMinutes}분 이내` });
  const extra = intent.cleanKeywords.filter((k) => k !== intent.regionKeyword && k !== x.placeName && !(x.placeName || "").startsWith(k));
  if (extra.length && !x.placeName) focus.push({ key: "keyword", icon: "🔑", label: "키워드", value: extra.join(", "), note: "단지명·태그에서 찾았어요" });
  focus.push({ key: "type", icon: "🏢", label: "찾는 대상", value: intent.primaryDomain === "apt" ? "아파트" : intent.primaryDomain === "redev" ? "재개발·정비구역" : intent.primaryDomain === "subscription" ? "분양·청약" : intent.primaryDomain === "regional" ? "지역 명소" : "아파트·재개발·청약·명소 전체" });

  const funnel: SearchExplanation["funnel"] = [{ label: x.placeName ? `${km(x.radius)} 안 아파트` : "위치·키워드에 맞는 아파트", count: x.locatedCount }];
  if (x.hasPrice) {
    funnel.push({ label: `${intent.dealType} 실거래가 있는 단지`, count: x.withPrice, note: x.priceChecked < x.locatedCount ? `${x.placeName ? "가까운" : "역세권·학군 점수가 높은"} ${x.priceChecked}곳까지 확인` : x.priceSource === "단지 정보" ? "실거래 조회 실패 · 단지 정보 가격 사용" : undefined });
    funnel.push({ label: `${intent.priceLabel?.split(" (")[0] || "가격"} 조건 일치`, count: x.priceMatches });
  }

  const suggestions: SearchExplanation["suggestions"] = [];
  const raw = intent.rawQuery;
  let verdict: SearchExplanation["verdict"];
  const fmt = (v: number) => formatManwon(Math.round(v / 100) * 100);
  if (!x.locatedCount) {
    verdict = { tone: "empty", title: "조건에 맞는 아파트를 찾지 못했어요", message: x.placeName ? `${x.placeName} 주변 ${km(x.radius)} 안에 등록된 아파트 단지가 없어요.` : "지역명이나 역 이름을 넣으면 더 정확하게 찾을 수 있어요. 예: \"다산역 3억대 매매\"" };
  } else if (!x.hasPrice) {
    verdict = { tone: "info", title: `${x.locatedCount.toLocaleString()}개 단지를 찾았어요`, message: x.placeName ? `${x.placeName}에서 가까운 순서로 보여드려요. 가격을 함께 적으면(예: \"4억대 매매\") 실거래가로 걸러 드려요.` : "역세권·학군 점수가 높은 순서로 보여드려요." };
  } else if (x.priceMatches >= 3 || (x.priceMatches > 0 && !x.alternativeIds.length)) {
    verdict = { tone: "match", title: `조건에 맞는 단지 ${x.priceMatches}곳`, message: `${intent.dealType} 대표 실거래가가 ${intent.priceLabel?.split(" (")[0]}인 단지만 골랐어요.${x.placeName ? " 가까운 순서예요." : ""}` };
  } else {
    const low = x.cheapest, high = x.priciest;
    const above = Boolean(low && intent.priceMaxManwon && low.price > intent.priceMaxManwon);
    const below = Boolean(high && intent.priceMinManwon && high.price < intent.priceMinManwon);
    const range = low && high ? `이 지역 ${intent.dealType} 실거래가는 ${fmt(low.price)}(${low.apt.name}) ~ ${fmt(high.price)}(${high.apt.name})예요.` : `${intent.dealType} 실거래가가 있는 단지가 없어요.`;
    verdict = {
      tone: x.alternativeIds.length ? "relaxed" : "empty",
      title: x.priceMatches ? `조건에 맞는 단지가 ${x.priceMatches}곳뿐이에요` : `${intent.priceLabel?.split(" (")[0] || "이 가격"} ${intent.dealType} 단지가 없어요`,
      message: `${range} ${above ? "찾으신 가격보다 모두 높아서, " : below ? "찾으신 가격보다 모두 낮아서, " : ""}${x.alternativeIds.length ? `가격이 가장 가까운 ${x.alternativeIds.length}곳을 '대안'으로 함께 보여드려요.` : ""}`,
    };
    const band = raw.match(/(\d+(?:\.\d+)?)\s*억\s*대/);
    if (band && above) suggestions.push({ label: `${Number(band[1]) + 1}억대로 넓혀 보기`, query: raw.replace(band[0], `${Number(band[1]) + 1}억대`) });
    else if (above && intent.priceMaxManwon && low) suggestions.push({ label: `${Math.ceil(low.price / 10000)}억 이하로 다시 찾기`, query: raw.replace(/(\d+(?:\.\d+)?)\s*억[^\s]*/, `${Math.ceil(low.price / 10000)}억 이하`) });
    if (intent.dealType === "매매") suggestions.push({ label: `전세로 같은 가격 보기`, query: /매매/.test(raw) ? raw.replace("매매", "전세") : `${raw} 전세` });
  }
  if (x.placeName && x.sampleDistrict && x.hasPrice && verdict.tone !== "match") {
    // "경기 남양주시" → "남양주", "서울 강남구" → "강남구"
    const words = x.sampleDistrict.split(" ").filter(Boolean);
    const last = words[words.length - 1] || "";
    const city = /시$/.test(last) && words.length > 1 ? last.replace(/시$/, "") : last;
    if (city && !raw.includes(city)) suggestions.push({ label: `${city} 전체에서 찾기`, query: raw.replace(intent.regionKeyword || x.placeName.replace(/역$/, ""), city) });
  }
  if (x.hasPrice && x.placeName) suggestions.push({ label: "가격 조건 없이 보기", query: raw.replace(/(\d+(?:\.\d+)?)\s*억\s*(?:대|이하|이내|이상|미만)?/g, "").replace(/\s+/g, " ").trim() });

  return { focus, funnel, verdict, suggestions: suggestions.filter((sg, i, arr) => sg.query && sg.query !== raw && arr.findIndex((o) => o.query === sg.query) === i).slice(0, 3), alternativeIds: x.alternativeIds, priceById: x.priceById, priceSource: x.priceSource };
}
