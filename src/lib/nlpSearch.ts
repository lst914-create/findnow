import type { Apartment } from "./apartments";
import { formatManwon } from "./searchFormat";
import { lookupDealPrices, type SearchExplanation } from "./unifiedSearch";
import { filterByRegionWords, searchByName } from "./aptNameMatch";
import { resolveStationOrPlace, getDistanceMeters, hasExplicitPlaceSignal, KNOWN_STATIONS } from "./searchGeoHelper";

export interface ParsedSearchQuery {
  keywords: string[];
  stationName?: string;
  maxWalkMinutes?: number;
  isNearSearch: boolean;
  isHangangSearch: boolean;
  isStationNearSearch: boolean;
  isNewApartment?: boolean; // 신축
  isLargeComplex?: boolean; // 대단지
  isSchoolZone?: boolean; // 초품아
  tradeType?: "rent" | "sale";
  targetPriceManwon?: number;
  priceMinManwon?: number;
  priceMaxManwon?: number;
  isPriceUpperBound?: boolean;
  isPriceLowerBound?: boolean;
  minPyeong?: number;
  maxPyeong?: number;
  summaryText?: string;
}

export const STOP_WORDS = new Set([
  "아파트", "단지", "가장", "가까운", "근처", "주변", "어디", "정보", "시세",
  "추천", "찾아줘", "있는", "원해", "좋은", "살기", "입구", "인근", "도보",
  "역에서", "역이랑", "역근처", "역주변", "에서", "으로", "이랑", "하고", "과", "와",
  "거리", "거리의", "분", "10분", "5분", "3분", "7분", "15분", "20분",
  "이내", "이하", "미만", "이상", "초과", "밑으로", "위로", "안으로", "정도",
  "대", "원", "억", "평", "평대"
]);

export function cleanKoreanParticle(word: string): string {
  return word.replace(/(에서가장|에서|으로|이랑|하고|에게|부터|까지|에는|에|이|가|은|는|을|를|의|로|인)$/, "");
}

export function extractSearchKeywords(rawQuery: string): ParsedSearchQuery {
  const trimmed = rawQuery.trim();
  if (!trimmed) {
    return {
      keywords: [],
      isNearSearch: false,
      isHangangSearch: false,
      isStationNearSearch: false,
    };
  }

  // 특수 의도 탐지
  const isHangangSearch = /(한강|리버|리버뷰|수변|강변|강조망)/i.test(trimmed);
  const isStationNearSearch = /(역세권|지하철역|전철역|역에서|역근처|역가까운)/i.test(trimmed);
  const isNearSearch = /(가장|가까운|근처|주변|인근|도보|앞|옆)/i.test(trimmed);
  const isNewApartment = /(신축|새아파트|최신)/i.test(trimmed);
  const isLargeComplex = /(대단지|대형단지|1000세대|천세대)/i.test(trimmed);
  const isSchoolZone = /(초품아|초등학교|안심통학|학군)/i.test(trimmed);

  // 1. 거래 형태 감지 (전세, 매매, 월세)
  let tradeType: "rent" | "sale" | undefined;
  if (/전세/i.test(trimmed)) tradeType = "rent";
  else if (/(매매|매매가)/i.test(trimmed)) tradeType = "sale";

  // 2. 평형 감지 ("20평대", "30평대", "40평대", "84", "59" 등)
  let minPyeong: number | undefined;
  let maxPyeong: number | undefined;

  const pyeongRangeMatch = trimmed.match(/(\d+)\s*평대/i);
  if (pyeongRangeMatch) {
    const p = parseInt(pyeongRangeMatch[1], 10);
    minPyeong = p;
    maxPyeong = p + 9;
  } else {
    const singlePyeongMatch = trimmed.match(/(\d+)\s*평/i);
    if (singlePyeongMatch) {
      const p = parseInt(singlePyeongMatch[1], 10);
      minPyeong = Math.max(10, p - 3);
      maxPyeong = p + 3;
    } else if (/\b84\b|84타입|84m/i.test(trimmed)) {
      minPyeong = 30;
      maxPyeong = 36;
    } else if (/\b59\b|59타입|59m/i.test(trimmed)) {
      minPyeong = 22;
      maxPyeong = 27;
    }
  }

  // 3. 가격 감지 (이내/이하/이상/대 등 정밀 파싱)
  let isPriceUpperBound = false;
  let isPriceLowerBound = false;
  let priceMinManwon: number | undefined;
  let priceMaxManwon: number | undefined;
  let targetPriceManwon: number | undefined;

  // "8억 이내", "8억 이하", "8억 미만", "8억 밑으로", "8억 안으로"
  const upperMatch = trimmed.match(/(\d+(?:\.\d+)?)\s*억\s*(?:(\d+)\s*천)?\s*(?:원)?\s*(이내|이하|미만|안으로|밑으로)/i);
  if (upperMatch) {
    const uk = parseFloat(upperMatch[1]);
    const cheon = upperMatch[2] ? parseInt(upperMatch[2], 10) : 0;
    priceMaxManwon = Math.round(uk * 10000 + cheon * 1000) - (upperMatch[3] === "미만" ? 1 : 0);
    isPriceUpperBound = true;
    targetPriceManwon = priceMaxManwon;
  }

  // "8억 이상", "8억 초과", "8억 위로", "8억 넘는"
  const lowerMatch = trimmed.match(/(\d+(?:\.\d+)?)\s*억\s*(?:(\d+)\s*천)?\s*(?:원)?\s*(이상|초과|위로|넘는)/i);
  if (lowerMatch) {
    const uk = parseFloat(lowerMatch[1]);
    const cheon = lowerMatch[2] ? parseInt(lowerMatch[2], 10) : 0;
    priceMinManwon = Math.round(uk * 10000 + cheon * 1000);
    isPriceLowerBound = true;
    targetPriceManwon = priceMinManwon;
  }

  if (!upperMatch && !lowerMatch) {
    const ukMatch = trimmed.match(/(\d+(?:\.\d+)?)\s*억\s*(?:(\d+)\s*천)?\s*(대|데|원)?/i);
    if (ukMatch) {
      const uk = parseFloat(ukMatch[1]);
      const cheon = ukMatch[2] ? parseInt(ukMatch[2], 10) : 0;
      targetPriceManwon = Math.round(uk * 10000 + cheon * 1000);

      if (ukMatch[3] === "대" || ukMatch[3] === "데") {
        // "5억대" = 5억 이상 6억 미만
        priceMinManwon = targetPriceManwon;
        priceMaxManwon = targetPriceManwon + 9999;
      } else {
        priceMinManwon = Math.max(0, targetPriceManwon - 10000);
        priceMaxManwon = targetPriceManwon + 10000;
      }
    }
  }

  // 4. 도보 시간 감지 ("도보 10분", "10분 거리", "초역세권")
  let maxWalkMinutes: number | undefined;
  const walkMatch = trimmed.match(/(?:도보\s*)?(\d+)\s*분(?:\s*거리|\s*이내|\s*안|\s*소요)?/i);
  if (walkMatch) {
    maxWalkMinutes = parseInt(walkMatch[1], 10);
  } else if (/초역세권/i.test(trimmed)) {
    maxWalkMinutes = 4;
  } else if (/(역세권|역근처|역인근)/i.test(trimmed)) {
    maxWalkMinutes = 8;
  }

  // 5. 역 이름 감지
  let stationName: string | undefined;
  const stationMatch = trimmed.match(/([가-힣]{2,8}역)/);
  if (stationMatch) {
    stationName = stationMatch[1];
  } else {
    for (const st of Object.keys(KNOWN_STATIONS)) {
      if (trimmed.includes(st)) {
        stationName = st.endsWith("역") ? st : `${st}역`;
        break;
      }
    }
  }

  // 6. 토큰 정제 (오탐 유발 단어 제거)
  const cleaned = trimmed
    .replace(/(\d+(?:\.\d+)?)\s*억\s*(?:(\d+)\s*천)?\s*(?:이내|이하|미만|이상|초과|안으로|밑으로|위로|대|데|원)?/gi, " ")
    .replace(/(\d+)\s*평(?:대)?/gi, " ")
    .replace(/(?:도보\s*)?\d+\s*분(?:\s*거리|\s*이내|\s*안|\s*소요)?/gi, " ")
    .replace(/(도보|거리|이내|이하|이상|미만|초과|밑으로|위로|안으로|분)/gi, " ")
    .replace(/(전세|매매|월세|매매가)/gi, " ")
    .replace(/(신축|새아파트|대단지|초품아)/gi, " ")
    .replace(/(역이랑|역에서|역근처|역주변|역인근)/gi, "역 ")
    .replace(/(가장|가까운|아파트|단지|추천|찾아줘|있는|원해|주변|어디|정보|시세|살기|좋은)/gi, " ");

  const rawTokens = trimmed.split(/\s+/);
  const cleanTokens = cleaned.split(/\s+/);

  const candidateKeywords = new Set<string>();

  [...rawTokens, ...cleanTokens].forEach((t) => {
    const word = t.trim();
    if (!word) return;

    const stripped = cleanKoreanParticle(word);
    [word, stripped].forEach((w) => {
      if (
        w.length >= 2 &&
        !STOP_WORDS.has(w) &&
        !/^(전세|매매|월세|억|억대|억데|아파트|단지|거리|도보|이내|이하|이상|평|평대)$/.test(w) &&
        // 단지 조건으로 이미 읽은 말 (위치 키워드로 보이면 안 된다)
        !/^(대단지|대형단지|신축|새아파트|초품아)$/.test(w) &&
        !/^\d+억/.test(w) &&
        // "84", "59" 같은 숫자만 있는 단어는 평형으로 이미 읽었으므로 키워드로 쓰지 않는다.
        !/^\d+$/.test(w) &&
        !/^\d+분/.test(w) &&
        !/^\d+평/.test(w)
      ) {
        candidateKeywords.add(w);
      }
    });

    if (word.endsWith("역") && word.length > 2) {
      candidateKeywords.add(word.slice(0, -1));
    }
  });

  return {
    keywords: Array.from(candidateKeywords),
    stationName,
    maxWalkMinutes,
    isNearSearch,
    isHangangSearch,
    isStationNearSearch,
    isNewApartment,
    isLargeComplex,
    isSchoolZone,
    tradeType,
    targetPriceManwon,
    priceMinManwon,
    priceMaxManwon,
    isPriceUpperBound,
    isPriceLowerBound,
    minPyeong,
    maxPyeong,
  };
}

export function scoreApartment(apt: Apartment, queryInfo: ParsedSearchQuery): number {
  const {
    keywords,
    tradeType,
    priceMinManwon,
    priceMaxManwon,
    isPriceUpperBound,
    isPriceLowerBound,
    minPyeong,
    maxPyeong,
    isNewApartment,
    isLargeComplex,
    isSchoolZone,
  } = queryInfo;

  // 1. 가격 상한/하한 엄격 필터링
  if (isPriceUpperBound && priceMaxManwon) {
    if (tradeType === "rent") {
      const rentMin = apt.rent_min || Math.round((apt.price_min ?? 0) * 0.55);
      if (rentMin > priceMaxManwon) return 0;
    } else {
      if ((apt.price_min ?? 0) > priceMaxManwon) return 0;
    }
  }

  if (isPriceLowerBound && priceMinManwon) {
    if (tradeType === "rent") {
      const rentMax = apt.rent_max || Math.round((apt.price_max ?? 0) * 0.6);
      if (rentMax < priceMinManwon) return 0;
    } else {
      if ((apt.price_max ?? 0) < priceMinManwon) return 0;
    }
  }

  // 2. 평형 필터링
  if (minPyeong && apt.area_pyeong && apt.area_pyeong < minPyeong) return 0;
  if (maxPyeong && apt.area_pyeong && apt.area_pyeong > maxPyeong) return 0;

  // 3. 신축/대단지 필터링
  if (isNewApartment && apt.built_year && apt.built_year < 2019 && !apt.tags?.includes("신축")) return 0;
  if (isLargeComplex && apt.household_count && apt.household_count < 800) return 0;
  if (isSchoolZone && (!apt.schools || apt.schools.length === 0) && !apt.tags?.includes("초품아")) return 0;

  let score = 0;

  if (keywords.length > 0) {
    let hasLocationOrNameMatch = false;

    for (const kw of keywords) {
      const lkw = kw.toLowerCase();

      // 이름 매칭
      if (apt.name.toLowerCase().includes(lkw)) {
        score += 45;
        hasLocationOrNameMatch = true;
      }
      // 세부 동/읍/면 (예: 다산동, 토평동, 대치동 등)
      if (apt.district && apt.district.toLowerCase().includes(lkw)) {
        score += 50;
        hasLocationOrNameMatch = true;
      }
      // 시/도/군 (예: 구리시, 남양주시, 서울)
      if (apt.region && apt.region.toLowerCase().includes(lkw)) {
        score += 30;
        hasLocationOrNameMatch = true;
      }
      // 지하철역
      if (apt.station && apt.station.toLowerCase().includes(lkw)) {
        score += 35;
        hasLocationOrNameMatch = true;
      }
      // 태그 매칭
      if (apt.tags?.some((t) => t.toLowerCase().includes(lkw))) {
        score += 15;
      }
    }

    if (!hasLocationOrNameMatch && queryInfo.targetPriceManwon === undefined && !queryInfo.stationName) {
      return 0;
    }
  } else {
    // 키워드가 없지만 가격 조건만 주어진 경우
    score = 10;
  }

  // 가격 근접도 가산점 (targetPriceManwon이 있을 때)
  if (queryInfo.targetPriceManwon) {
    const aptPrice = ((apt.price_min ?? 0) + (apt.price_max ?? 0)) / 2;
    const diff = Math.abs(aptPrice - queryInfo.targetPriceManwon);
    const priceScore = Math.max(0, 30 - Math.round((diff / queryInfo.targetPriceManwon) * 30));
    score += priceScore;
  }

  return score;
}

export interface NlpSearchResult {
  apartments: Apartment[];
  targetCenter: { lat: number; lng: number } | null;
  queryInfo: ParsedSearchQuery;
  summaryBadge: string;
  /** 검색어를 어떻게 읽고 어떤 순서로 좁혔는지 (설명 카드용) */
  explanation: SearchExplanation;
}

const PRICE_LOOKUP_LIMIT = 360;
const km = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1).replace(/\.0$/, "")}km` : `${m}m`);

/** 신축·대단지·초품아·평형처럼 가격이 아닌 단지 조건. 통과 여부와 탈락 사유를 돌려준다. */
function attributeCheck(apt: Apartment, q: ParsedSearchQuery) {
  if (q.minPyeong && apt.area_pyeong && apt.area_pyeong < q.minPyeong) return false;
  if (q.maxPyeong && apt.area_pyeong && apt.area_pyeong > q.maxPyeong) return false;
  if (q.isNewApartment && !(apt.built_year && apt.built_year >= 2019) && !apt.tags?.includes("신축")) return false;
  if (q.isLargeComplex && (apt.household_count || 0) < 800) return false;
  if (q.isSchoolZone && (!apt.schools || apt.schools.length === 0) && !apt.tags?.includes("초품아")) return false;
  return true;
}

export async function searchApartmentsWithNlp(
  rawQuery: string,
  allApartments: Apartment[]
): Promise<NlpSearchResult> {
  const queryInfo = extractSearchKeywords(rawQuery);
  const { keywords } = queryInfo;
  const dealType = queryInfo.tradeType === "rent" ? "전세" : "매매";
  const hasPrice = Boolean(queryInfo.priceMaxManwon || queryInfo.priceMinManwon);
  const hasAttr = Boolean(queryInfo.minPyeong || queryInfo.isNewApartment || queryInfo.isLargeComplex || queryInfo.isSchoolZone);

  let targetCenter: { lat: number; lng: number } | null = null;
  // 위치·키워드 단계는 가격을 보지 않는다. 가격은 아래에서 실거래가로 따로 판단한다.
  const noPrice: ParsedSearchQuery = { ...queryInfo, targetPriceManwon: undefined, isPriceUpperBound: false, isPriceLowerBound: false, priceMinManwon: undefined, priceMaxManwon: undefined };

  // 1) 위치: 역·장소 반경 또는 지역명·단지명 키워드
  // 지역명(시군구·동)이 들어 있고 특정 지점을 가리키는 말이 없으면 지역 전체에서 찾는다.
  // (예전에는 "해운대"를 장소 검색에 넘겨 "영산대학교 해운대캠퍼스" 반경으로 좁혀 버렸다.)
  const regionWords = keywords.filter((kw) =>
    allApartments.some((apt) => apt.region?.includes(kw) || apt.district?.includes(kw))
  );
  // 단지 이름이 들어 있으면 이름이 맞는 단지를 가장 먼저 찾는다
  const named = searchByName(rawQuery, allApartments);
  const nameHits = named.matches?.length ? named.matches : null;
  const missingName = named.matches && !named.matches.length && named.regionWords.length ? named.nameWords.join(" ") : "";
  const preferRegion = Boolean(nameHits) || ((regionWords.length > 0 || named.regionWords.length > 0) && !hasExplicitPlaceSignal(rawQuery));
  const stationLoc = preferRegion ? null : await resolveStationOrPlace(rawQuery);
  const walkMinLimit = queryInfo.maxWalkMinutes || 15;
  const baseRadius = walkMinLimit * 80 + 200;
  let radius = baseRadius;
  let radiusExpanded = false;
  const distById: Record<string, number> = {};
  let located: Apartment[] = [];

  let near: ((maxM: number) => Apartment[]) | null = null;
  if (stationLoc) {
    targetCenter = { lat: stationLoc.lat, lng: stationLoc.lng };
    near = (maxM: number) => {
      const list: Apartment[] = [];
      for (const apt of allApartments) {
        if (!apt.lat || !apt.lng) continue;
        const distM = getDistanceMeters(stationLoc.lat, stationLoc.lng, apt.lat, apt.lng);
        if (distM > maxM) continue;
        const walkMin = Math.round(distM / 80);
        distById[apt.id] = distM;
        list.push({ ...apt, walk_minutes: walkMin, station: stationLoc.name, station_dist: `${stationLoc.name} 도보 ${walkMin}분 (${distM}m)` });
      }
      return list.sort((a, b) => distById[a.id] - distById[b.id]);
    };
    located = near(radius);
    if (located.filter((a) => attributeCheck(a, queryInfo)).length < 3) { radius = 3000; radiusExpanded = true; located = near(radius); }
  } else if (nameHits) {
    located = nameHits;
  } else if (named.regionWords.length) {
    // 지역만 적은 검색: 같은 이름의 다른 지역 동은 빼고, 거래가 있는 큰 단지부터
    located = [...filterByRegionWords(allApartments, named.regionWords)].sort((a, b) => Number((b.price_min || 0) > 0) - Number((a.price_min || 0) > 0) || (b.household_count || 0) - (a.household_count || 0));
  } else if (keywords.length > 0 || queryInfo.targetPriceManwon !== undefined) {
    located = allApartments
      .map((apt) => ({ apt, score: scoreApartment(apt, { ...noPrice, minPyeong: undefined, maxPyeong: undefined, isNewApartment: false, isLargeComplex: false, isSchoolZone: false }) }))
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((item) => item.apt);
    // 지역명과 단지명이 함께 들어온 검색("잠실 엘스", "양평 우방아이유쉘")은 둘 다 맞는 단지로 좁힌다.
    // 예전에는 키워드 중 하나만 맞아도 통과해 잠실 단지 40곳 + 다른 지역의 '씨엘스톤'까지 섞였다.
    const nameWords = keywords.filter((kw) => !regionWords.includes(kw) && kw.length >= 2);
    if (regionWords.length && nameWords.length) {
      const inPlace = (apt: Apartment, kw: string) => Boolean(apt.region?.includes(kw) || apt.district?.includes(kw) || apt.name.includes(kw));
      const narrowed = located.filter((apt) => regionWords.some((kw) => inPlace(apt, kw)) && nameWords.some((kw) => apt.name.includes(kw)));
      if (narrowed.length) located = narrowed;
    }
  } else {
    located = allApartments;
  }

  // 2) 단지 조건 (평형·신축·대단지·초품아)
  let attrPassed = located.filter((a) => attributeCheck(a, queryInfo));

  // 3) 가격: 지도 마커와 같은 국토부 실거래 대표가로 판단 (가격 정보가 없는 단지는 조건 판단에서 제외)
  let filtered = attrPassed;
  let priceChecked = 0, withPrice = 0, priceMatches = 0;
  let priceSource: SearchExplanation["priceSource"] = null;
  const priceById: Record<string, number> = {};
  let alternativeIds: string[] = [];
  let cheapest: { apt: Apartment; price: number } | null = null;
  let priciest: { apt: Apartment; price: number } | null = null;
  const inRange = (p: number) => (!queryInfo.priceMinManwon || p >= queryInfo.priceMinManwon) && (!queryInfo.priceMaxManwon || p <= queryInfo.priceMaxManwon);
  const gap = (p: number) => (queryInfo.priceMinManwon && p < queryInfo.priceMinManwon ? queryInfo.priceMinManwon - p : queryInfo.priceMaxManwon && p > queryInfo.priceMaxManwon ? p - queryInfo.priceMaxManwon : 0);
  const applyPrice = async () => {
    cheapest = null; priciest = null; alternativeIds = [];
    const targets = attrPassed.slice(0, PRICE_LOOKUP_LIMIT);
    const live = await lookupDealPrices(targets, dealType);
    priceSource = live ? "실거래" : "단지 정보";
    priceChecked = targets.length;
    const priced: { apt: Apartment; price: number }[] = [];
    for (const apt of targets) {
      const price = live ? live[apt.id] : dealType === "매매" ? apt.price_min || 0 : apt.rent_min || 0;
      if (price && price > 0) { priced.push({ apt, price }); priceById[apt.id] = price; }
    }
    withPrice = priced.length;
    for (const x of priced) {
      if (!cheapest || x.price < cheapest.price) cheapest = x;
      if (!priciest || x.price > priciest.price) priciest = x;
    }
    const matches = priced.filter((x) => inRange(x.price));
    priceMatches = matches.length;
    filtered = matches.map((x) => x.apt);
    if (matches.length < 3) {
      const alternatives = priced.filter((x) => !inRange(x.price)).sort((a, b) => gap(a.price) - gap(b.price)).slice(0, 6 - matches.length);
      alternativeIds = alternatives.map((x) => x.apt.id);
      filtered = [...filtered, ...alternatives.map((x) => x.apt)];
    }
  };
  if (hasPrice) {
    await applyPrice();
    // 역 반경 안에서 가격까지 맞는 단지가 3곳 미만이면 3km(도보 약 35분)로 한 번 넓혀 다시 찾는다.
    if (near && !radiusExpanded && priceMatches < 3) {
      const wider = near(3000);
      if (wider.length > located.length) {
        radius = 3000; radiusExpanded = true; located = wider;
        attrPassed = located.filter((a) => attributeCheck(a, queryInfo));
        await applyPrice();
      }
    }
  }

  // 클로저 안에서 바뀐 값이라 타입 추론이 null로 고정되므로 명시적으로 넓혀 둔다.
  const low = cheapest as { apt: Apartment; price: number } | null;
  const high = priciest as { apt: Apartment; price: number } | null;

  // 중심 좌표가 없으면 결과 단지 평균 좌표로 설정
  if (!targetCenter && filtered.length > 0) {
    const sample = filtered.filter((a) => a.lat && a.lng).slice(0, 8);
    if (sample.length > 0) {
      targetCenter = {
        lat: sample.reduce((sum, a) => sum + (a.lat ?? 0), 0) / sample.length,
        lng: sample.reduce((sum, a) => sum + (a.lng ?? 0), 0) / sample.length,
      };
    }
  }

  // 4) 설명 만들기
  const priceLabel = queryInfo.isPriceUpperBound && queryInfo.priceMaxManwon
    ? `${formatManwon(Math.round(queryInfo.priceMaxManwon / 1000) * 1000)} ${/미만/.test(rawQuery) ? "미만" : "이하"}`
    : queryInfo.isPriceLowerBound && queryInfo.priceMinManwon
      ? `${formatManwon(queryInfo.priceMinManwon)} 이상`
      : queryInfo.priceMinManwon !== undefined && queryInfo.priceMaxManwon !== undefined
        ? `${formatManwon(queryInfo.priceMinManwon)} ~ ${formatManwon(queryInfo.priceMaxManwon)}`
        : "";
  const placeName = stationLoc?.name;
  const locationLabel = placeName ? `${placeName} 반경 ${km(radius)}` : keywords.length ? keywords.slice(0, 3).join(" · ") : "전국";
  const attrLabels = [
    queryInfo.minPyeong ? `${queryInfo.minPyeong}~${queryInfo.maxPyeong}평` : "",
    queryInfo.isNewApartment ? "신축(2019년 이후)" : "",
    queryInfo.isLargeComplex ? "대단지(800세대 이상)" : "",
    queryInfo.isSchoolZone ? "초품아(단지 옆 초등학교)" : "",
  ].filter(Boolean);

  const focus: SearchExplanation["focus"] = [{
    key: "loc", icon: "📍", label: "위치", value: locationLabel,
    note: placeName
      ? (radiusExpanded ? `도보 ${walkMinLimit}분(${km(baseRadius)}) 안에서 조건에 맞는 단지가 적어 넓혔어요` : `도보 약 ${walkMinLimit}분 거리 기준 · 가까운 순`)
      : keywords.length ? "단지명·동네·역 이름이 일치하는 단지" : "위치 조건 없음",
  }];
  if (hasPrice) focus.push({ key: "price", icon: "💰", label: "가격", value: `${dealType} ${priceLabel}`, note: `${queryInfo.tradeType ? "" : "거래 유형이 없어 매매로 봤어요 · "}최근 5년 대표 실거래가 기준` });
  if (attrLabels.length) focus.push({ key: "attr", icon: "🏢", label: "단지 조건", value: attrLabels.join(" · "), note: queryInfo.minPyeong ? "대표 평형 기준" : undefined });
  if (!attrLabels.length) focus.push({ key: "target", icon: "🏢", label: "찾는 대상", value: "아파트 단지", note: hasPrice ? "실거래가 있는 단지만 가격 판단" : undefined });

  const funnel: SearchExplanation["funnel"] = [{ label: placeName ? `${km(radius)} 안 아파트` : "위치·키워드에 맞는 아파트", count: located.length }];
  if (hasAttr) funnel.push({ label: `${attrLabels.join("·")} 조건`, count: attrPassed.length });
  if (hasPrice) {
    funnel.push({ label: `${dealType} 실거래가 있는 단지`, count: withPrice, note: priceChecked < attrPassed.length ? `가까운 ${priceChecked}곳까지 확인` : undefined });
    funnel.push({ label: `${priceLabel} 조건 일치`, count: priceMatches });
  }

  const matchCount = hasPrice ? priceMatches : filtered.length;
  const matched = filtered.filter((a) => !alternativeIds.includes(a.id));
  const fmt = (v: number) => formatManwon(Math.round(v / 100) * 100);
  let verdict: SearchExplanation["verdict"];
  if (!located.length) {
    verdict = { tone: "empty", title: "검색어에 맞는 지역·단지를 찾지 못했어요", message: "역 이름, 동네 이름, 단지명을 넣어 다시 검색해 보세요. 예: \"다산역 5억 이하\", \"토평동 25평\"." };
  } else if (!matchCount) {
    const range = low && high ? ` 이 지역 ${dealType} 실거래가는 ${fmt(low.price)}(${low.apt.name}) ~ ${fmt(high.price)}예요.` : "";
    verdict = { tone: alternativeIds.length ? "relaxed" : "empty", title: hasPrice ? `${priceLabel} 조건에 맞는 단지가 없어요` : "조건에 맞는 단지가 없어요", message: `${hasAttr && !attrPassed.length ? `${attrLabels.join("·")} 조건을 만족하는 단지가 없었어요.` : ""}${range}${alternativeIds.length ? " 대신 가격이 가장 가까운 단지를 보여드려요." : ""}` };
  } else if (hasPrice) {
    const prices = matched.map((a) => priceById[a.id]).filter(Boolean);
    const lo = Math.min(...prices), hi = Math.max(...prices);
    verdict = {
      tone: matchCount < 3 ? "relaxed" : "match",
      title: `${placeName ? placeName + " 근처에서 " : ""}${priceLabel} ${dealType} 가능한 단지 ${matchCount}곳을 찾았어요`,
      message: `실거래가 확인된 ${withPrice}곳 중 ${dealType} 대표가가 ${priceLabel}인 단지만 남겼어요. 찾은 단지의 가격대는 ${fmt(lo)}${lo !== hi ? ` ~ ${fmt(hi)}` : ""}이고, ${placeName ? "역에서 가까운 순서" : "검색어 일치도 순서"}로 보여드려요.${matchCount < 3 && alternativeIds.length ? " 결과가 적어 가격이 가장 가까운 단지도 함께 보여드려요." : ""}`,
    };
  } else {
    verdict = { tone: "info", title: `${locationLabel}에서 ${matchCount}개 단지를 찾았어요`, message: `${hasAttr ? `${attrLabels.join("·")} 조건을 적용했어요. ` : ""}${placeName ? "역에서 가까운 순서로" : "검색어와 많이 일치하는 순서로"} 보여드려요. 가격을 함께 적으면(예: "5억 이하") 실거래가로 걸러 드려요.` };
  }

  if (missingName) verdict = { ...verdict, tone: "relaxed", message: `"${missingName}" 이름의 단지는 찾지 못해 ${named.regionWords.join(" ")} 지역 단지를 보여드려요. ${verdict.message}` };

  // 눈여겨볼 단지: 가장 가까운 · 가장 저렴한 · 가장 새 · 가장 큰 단지
  const highlights: NonNullable<SearchExplanation["highlights"]> = [];
  const pool = matched.length ? matched : filtered;
  const priceText = (a: Apartment) => (priceById[a.id] ? ` · ${dealType} ${fmt(priceById[a.id])}` : "");
  if (placeName && pool.length) {
    const a = pool.reduce((m, x) => (distById[x.id] < distById[m.id] ? x : m));
    highlights.push({ icon: "🚶", label: "가장 가까운 단지", id: a.id, name: a.name, detail: `도보 ${Math.round(distById[a.id] / 80)}분 (${km(distById[a.id])})${priceText(a)}` });
  }
  const pricedPool = pool.filter((a) => priceById[a.id]);
  if (pricedPool.length) {
    const a = pricedPool.reduce((m, x) => (priceById[x.id] < priceById[m.id] ? x : m));
    if (!highlights.some((h) => h.id === a.id)) highlights.push({ icon: "💸", label: "가장 저렴한 단지", id: a.id, name: a.name, detail: `${dealType} ${fmt(priceById[a.id])}${a.built_year ? ` · ${a.built_year}년` : ""}` });
  }
  const dated = pool.filter((a) => a.built_year);
  if (dated.length) {
    const a = dated.reduce((m, x) => ((x.built_year || 0) > (m.built_year || 0) ? x : m));
    if (!highlights.some((h) => h.id === a.id)) highlights.push({ icon: "✨", label: "가장 새 단지", id: a.id, name: a.name, detail: `${a.built_year}년 준공${priceText(a)}` });
  }
  const sized = pool.filter((a) => a.household_count);
  if (sized.length > 1) {
    const a = sized.reduce((m, x) => ((x.household_count || 0) > (m.household_count || 0) ? x : m));
    if (!highlights.some((h) => h.id === a.id)) highlights.push({ icon: "🏘️", label: "가장 큰 단지", id: a.id, name: a.name, detail: `${(a.household_count || 0).toLocaleString()}세대${priceText(a)}` });
  }

  const suggestions: SearchExplanation["suggestions"] = [];
  const base = rawQuery.replace(/(\d+(?:\.\d+)?)\s*억\s*(?:(\d+)\s*천)?\s*(?:원)?\s*(이내|이하|미만|안으로|밑으로|이상|초과|위로|넘는|대|데)?/, "").replace(/\s+/g, " ").trim();
  if (hasPrice && matchCount < 3 && queryInfo.priceMaxManwon && low && low.price > queryInfo.priceMaxManwon) {
    const next = Math.ceil(low.price / 10000);
    suggestions.push({ label: `${next}억 이하로 넓혀 보기`, query: `${base} ${next}억 이하`.trim() });
  }
  if (placeName && !radiusExpanded && matchCount < 5 && walkMinLimit < 20) suggestions.push({ label: "도보 20분까지 넓히기", query: `${rawQuery.replace(/(?:도보\s*)?\d+\s*분/, "").trim()} 도보 20분` });
  if (hasPrice && dealType === "매매") suggestions.push({ label: "전세로 같은 가격 보기", query: `${base} 전세 ${priceLabel.replace(/\s*~.*$/, "")}`.replace(/\s+/g, " ").trim() });
  if (hasPrice) suggestions.push({ label: "가격 조건 없이 보기", query: base || rawQuery });

  const summaryBadge = `${locationLabel}${hasPrice ? ` · ${dealType} ${priceLabel}` : ""}${attrLabels.length ? ` · ${attrLabels.join(" · ")}` : ""} → ${matchCount}곳`;

  return {
    apartments: filtered,
    targetCenter,
    queryInfo,
    summaryBadge,
    explanation: { focus, funnel, verdict, suggestions: suggestions.slice(0, 3), alternativeIds, priceById, priceSource, highlights: highlights.slice(0, 4) },
  };
}
