import type { Apartment } from "@/lib/apartments";
import { hasExplicitPlaceSignal } from "./searchGeoHelper";

/** 자주 쓰는 단지 별명 */
const NICKNAMES: Record<string, string> = {
  마래푸: "마포래미안푸르지오", 아리팍: "아크로리버파크", 래대팰: "래미안대치팰리스", 원베일리: "래미안원베일리", 올팍포: "올림픽파크포레온",
  헬리오: "헬리오시티", 경자: "경희궁자이", 반자: "반포자이", 고래힐: "고덕래미안힐스테이트", 고그: "고덕그라시움", 엘리트: "잠실엘스", 엘시티: "해운대엘시티",
};
/** 단지 이름에 흔히 들어가는 브랜드·건설사. 같은 글자의 동 이름(삼성동 등)이 있어도 이름으로 본다. */
const BRANDS = /^(자이|래미안|푸르지오|힐스테이트|아이파크|더샵|이편한세상|e편한세상|롯데캐슬|두산|현대|삼성|한신|우성|쌍용|대림|벽산|주공|한양|극동|동아|신동아|부영|금호|코오롱|엘스|리센츠)$/i;
const SIDO = ["서울", "경기", "인천", "부산", "대구", "대전", "광주", "울산", "세종", "강원", "충북", "충남", "전북", "전남", "경북", "경남", "제주"];
const FULL_SIDO: Record<string, string> = { 서울시: "서울", 서울특별시: "서울", 경기도: "경기", 인천시: "인천", 부산시: "부산", 대구시: "대구", 대전시: "대전", 광주광역시: "광주", 울산시: "울산", 세종시: "세종", 강원도: "강원", 충청북도: "충북", 충청남도: "충남", 전라북도: "전북", 전라남도: "전남", 경상북도: "경북", 경상남도: "경남", 제주도: "제주" };

/** 띄어쓰기·"아파트"·한글/영문 브랜드 표기 차이를 없앤 비교용 이름 */
export const squashName = (name: string) => name.toLowerCase().replace(/[\s()\-·,.&']/g, "").replace(/아파트/g, "")
  .replace(/이편한세상/g, "e편한세상").replace(/에스케이/g, "sk").replace(/에스케이뷰|skview/g, "sk뷰").replace(/엘에이치/g, "lh").replace(/지에스/g, "gs")
  .replace(/thesharp|더샾/g, "더샵").replace(/thefirst/g, "더퍼스트").replace(/ipark/g, "아이파크").replace(/에스클래스/g, "s클래스").replace(/hillstate/g, "힐스테이트").replace(/엘시티/g, "lct").replace(/prugio/g, "푸르지오").replace(/xi(?![a-z])/g, "자이")
  // 목동신시가지는 단지마다 "목동7단지", "목동신시가지2아파트"처럼 적혀 있어 한 가지로 맞춘다
  .replace(/목동신시가지(\d+)(단지)?|^신시가지(\d+)단지/g, (_, a, _b, c) => `목동${a || c}단지`);
const squashCache = new WeakMap<object, string>();
const squashed = (apt: Apartment) => {
  let v = squashCache.get(apt);
  if (v === undefined) { v = squashName(apt.name); squashCache.set(apt, v); }
  return v;
};
/** "타워팰리스1차"·"은마2단지"에서 차수·단지 번호를 뺀 이름 */
const noPhase = (name: string) => name.replace(/\d+(차|단지)$/, "");
const noJugong = (name: string) => name.replace(/주공/g, "");

let regionWords: { from: Apartment[]; words: Set<string> } | null = null;
function regionWordSet(apartments: Apartment[]) {
  if (regionWords?.from === apartments) return regionWords.words;
  const words = new Set<string>([...SIDO, ...Object.keys(FULL_SIDO)]);
  for (const apt of apartments) {
    for (const part of [...apt.region.split(" "), ...apt.district.split(" ")]) {
      if (part.length < 2) continue;
      words.add(part);
      const stem = part.replace(/\d*가$/, "").replace(/[시군구동읍면리]$/, "");
      if (stem.length >= 2) words.add(stem);
    }
  }
  regionWords = { from: apartments, words };
  return words;
}

/** 한 단지가 지역 낱말(시·도, 시·군·구, 동)에 맞는지 */
export function inRegionWord(apt: Pick<Apartment, "region" | "district">, word: string): boolean {
  const w = FULL_SIDO[word] || word;
  // 시·도 이름은 동 이름으로 찾지 않는다 ("부산 자이"에 경기 오산시 부산동이 섞이던 문제)
  if (SIDO.includes(w)) return apt.region.startsWith(w) || apt.region.split(" ").slice(1).some((p) => p.startsWith(w));
  return apt.region.split(" ").slice(1).some((p) => p.startsWith(w)) || apt.region.includes(w) || apt.district.split(" ").some((p) => p.startsWith(w));
}

/**
 * 지역 낱말로 거른다. "노원"처럼 시·군·구 이름이면 그 시·군·구만 남기고, 이름만 같은 동(대구 북구 노원동)은 뺀다.
 */
export function filterByRegionWords(apartments: Apartment[], words: string[]): Apartment[] {
  let rows = apartments;
  for (const word of words) {
    const w = FULL_SIDO[word] || word;
    const admin = rows.filter((apt) => (SIDO.includes(w) && apt.region.startsWith(w)) || apt.region.split(" ").slice(1).some((p) => p.startsWith(w) || p.replace(/^(수원|성남|고양|용인|안양|안산|부천|화성|청주|천안|전주|포항|창원)시?/, "").startsWith(w)));
    const next = admin.length ? admin : rows.filter((apt) => inRegionWord(apt, w));
    if (next.length) rows = next;
  }
  return rows;
}

export interface NameSearch {
  /** 이름이 맞는 단지 (가장 비슷한 순). 이름 낱말이 없으면 null */
  matches: Apartment[] | null;
  regionWords: string[];
  nameWords: string[];
  /** 브랜드만이 아니라 특정 단지를 가리키는 이름으로 찾았는지 ("자이"는 false, "잠실엘스"는 true) */
  specific: boolean;
  /** 같은 이름의 단지는 없어서, 적은 말이 이름과 주소에 나뉘어 들어 있는 비슷한 단지를 찾았는지 */
  similar?: boolean;
}

/** 이름에 자주 붙는 택지지구 이름과 실제 동. 단지 주소에는 지구 이름이 없어 따로 알려 준다. */
const TOWNS: [string, RegExp][] = [["도안", /^대전 유성구 (상대|원신흥|봉명|용계|구암)동/]];
export const BRAND_IN_NAME = /자이|래미안|푸르지오|힐스테이트|아이파크|더샵|e편한세상|롯데캐슬|노블랜드|디엠시티|베르디움|호반써밋|우미린|s클래스|데시앙|한신더휴|포레나|코아루|센트레빌|하늘채|스위첸|sk뷰|수자인|유보라|어울림|두산위브|풍경채|칸타빌|리슈빌|파밀리에|한라비발디|금강펜테리움|서희스타힐스|아크로|디에이치|써밋|주공|현대|삼성|한신|우성|쌍용|대림|벽산/;
const placeCache = new WeakMap<object, string>();
const placeOf = (apt: Apartment) => {
  let v = placeCache.get(apt);
  if (v === undefined) {
    const full = `${apt.region} ${apt.district}`;
    v = `${full.toLowerCase().replace(/ /g, "|")}|${TOWNS.filter(([, at]) => at.test(full)).map(([town]) => town).join("|")}`;
    placeCache.set(apt, v);
  }
  return v;
};

/**
 * 똑같은 이름이 없을 때, 적은 말을 두 글자 이상 조각으로 나눠 이름과 주소에서 찾는다.
 * "월배아이파크" → 월배1차 아이파크, "힐스테이트대구범어" → (대구) 힐스테이트 범어.
 * 모든 글자가 맞는 단지를 먼저 쓰고, 없으면 브랜드와 지역이 맞고 3분의 1까지만 다른 단지를 고른다.
 */
function similarNames(query: string, apartments: Apartment[]): Apartment[] {
  const q = squashName(query).replace(/국제신도시|신도시|혁신도시|택지지구|지구/g, (m) => (m === "혁신도시" ? "혁신" : ""));
  const brand = q.match(BRAND_IN_NAME)?.[0];
  if (q.length < 5) return [];
  const hits: { apt: Apartment; miss: number; inName: number; rest: number }[] = [];
  for (const apt of apartments) {
    const name = squashed(apt), place = placeOf(apt);
    if (brand ? !name.includes(brand) : !name.includes(q.slice(0, 2)) && !place.includes(q.slice(0, 2))) continue;
    // best[i]: 앞 i글자까지 [못 찾은 글자, 이름에서 찾은 글자 수]
    const best: [number, number][] = [[0, 0]];
    for (let i = 1; i <= q.length; i++) {
      let top: [number, number] = [best[i - 1][0] + 1, best[i - 1][1]];
      for (let j = 0; j <= i - 2; j++) {
        const piece = q.slice(j, i), named = name.includes(piece);
        if (!named && !place.includes(piece)) continue;
        const next: [number, number] = [best[j][0], best[j][1] + (named ? i - j : 0)];
        if (next[0] < top[0] || (next[0] === top[0] && next[1] > top[1])) top = next;
      }
      best.push(top);
    }
    const [miss, inName] = best[q.length];
    if (inName < 3 || (miss && (!brand || miss > q.length / 3 || q.length - miss - brand.length < 2))) continue;
    hits.push({ apt, miss, inName, rest: noPhase(name).length - inName });
  }
  const least = Math.min(...hits.map((x) => x.miss));
  return dedupe(hits.filter((x) => x.miss === least)
    .sort((a, b) => b.inName - a.inName || a.rest - b.rest || (b.apt.household_count || 0) - (a.apt.household_count || 0)).map((x) => x.apt)).slice(0, 12);
}

/** "울산문수로아이파크"처럼 지역을 붙여 쓴 낱말을 지역과 이름으로 나눈다. */
function splitRegionPrefix(word: string, regions: Set<string>): [string, string] | null {
  for (let i = Math.min(word.length - 2, 6); i >= 2; i--) {
    if (regions.has(word.slice(0, i))) return [word.slice(0, i), word.slice(i)];
  }
  return null;
}

/** 역·학교 같은 장소만 적은 낱말인지 ("잠실역", "동화고") */
const PURE_PLACE = /^[가-힣a-z0-9]+(역|학교|대학|캠퍼스|병원|백화점|공원|시청|구청|군청|터미널|마트|해수욕장|호수|사거리|고|중|초)$/;

/** 같은 동네에 같은 이름으로 두 번 올라온 단지는 정보가 많은 쪽만 남긴다. */
function dedupe(rows: Apartment[]): Apartment[] {
  const seen = new Map<string, number>(), out: Apartment[] = [];
  for (const apt of rows) {
    const key = `${squashed(apt)}|${apt.region.replace(/시 /, "")}|${apt.district}`, at = seen.get(key);
    if (at === undefined) { seen.set(key, out.length); out.push(apt); }
    else if (!out[at].id.startsWith("kapt-") && (apt.id.startsWith("kapt-") || (apt.household_count || 0) > (out[at].household_count || 0))) out[at] = apt;
  }
  return out;
}

/** 단지 번호 없이 "목동신시가지"만 적으면 1~14단지를 번호 순서로 모두 돌려준다. */
function mokdongNewTown(query: string, apartments: Apartment[]): Apartment[] {
  if (!/^(서울)?(양천구?)?목동신시가지(단지)?$/.test(squashName(query))) return [];
  const no = (apt: Apartment) => Number(squashed(apt).match(/^목동(\d+)단지$/)?.[1] || 0);
  return dedupe(apartments.filter((apt) => apt.region === "서울 양천구" && no(apt) >= 1 && no(apt) <= 14)).sort((a, b) => no(a) - no(b));
}

/** 검색어에서 지역 낱말과 단지 이름 낱말을 나눠, 이름이 맞는 단지를 찾는다. */
export function searchByName(rawQuery: string, apartments: Apartment[]): NameSearch {
  const newTown = mokdongNewTown(rawQuery, apartments);
  if (newTown.length) return { matches: newTown, regionWords: [], nameWords: ["목동신시가지"], specific: true };
  const text = rawQuery
    .replace(/\d+(?:\.\d+)?\s*(?:억)?\s*[~\-]\s*(?=\d+(?:\.\d+)?\s*억)/g, " ")
    .replace(/\d+(?:\.\d+)?\s*억\s*(?:\d+\s*천)?\s*(?:만?\s*원)?\s*(이내|이하|미만|이상|초과|안으로|밑으로|위로|넘는|대)?/g, " ")
    .replace(/\d+\s*(평대|평형|평|㎡|타입|분)/g, " ")
    .replace(/(초역세권|역세권|초품아|신축|구축|대단지|대형단지|새아파트|매매가?|전세가?|월세|실거래가?|시세|추천(해줘)?|찾아줘|알려줘|가격|투자금|투자비|분양가?|청약|재개발|재건축)/g, " ")
    .replace(/아파트/g, " ");
  const words = text.split(/\s+/).map((w) => w.trim()).filter((w) => w.length >= 2 && !/^\d+$/.test(w) && w !== "단지" && w !== "이하" && w !== "이상");
  const regions = regionWordSet(apartments);
  const regionHits: string[] = [], nameWords: string[] = [];
  for (const word of words) {
    const w = NICKNAMES[word] || word;
    if (!BRANDS.test(w) && regions.has(w)) regionHits.push(w);
    else nameWords.push(w);
  }
  const none = (matches: Apartment[] | null): NameSearch => ({ matches, regionWords: regionHits, nameWords, specific: false });
  const place = hasExplicitPlaceSignal(rawQuery);
  if (!nameWords.length || (place && /(근처|주변|가까운|가까이|인근|부근|도보|앞에|옆에|건너)/.test(rawQuery))) return none(null);

  const keys = nameWords.map(squashName).filter((k) => k.length >= 2);
  if (!keys.length) return none(null);
  const joined = keys.join("");
  // 적은 순서 그대로("힐스테이트 고덕") 비교하고, 지역을 앞에 붙인 이름도 함께 본다
  const typed = squashName(words.map((w) => NICKNAMES[w] || w).join("")), regionFirst = squashName([...regionHits, ...nameWords].join(""));
  const score = (apt: Apartment, drop: (s: string) => string) => {
    const name = drop(squashed(apt)), j = drop(joined), fulls = [drop(typed), drop(regionFirst)];
    if (!name || !j) return 0;
    if (fulls.includes(name) || name === j) return 100;
    // 번호 없이 적은 이름은 1차·2차도 맞는 것으로 본다 ("타워팰리스" → 강남 타워팰리스1차). 똑같은 이름("해운대자이")보다는 뒤에 둔다
    if (fulls.includes(noPhase(name)) || noPhase(name) === j) return 99;
    if (fulls.some((f) => name.startsWith(f))) return 90;
    if (fulls.some((f) => name.includes(f))) return 80;
    return keys.every((k) => drop(k) && name.includes(drop(k))) ? (name.startsWith(j) ? 75 : 70) : 0;
  };
  const brandOnly = nameWords.every((w) => BRANDS.test(w));
  const finish = (hits: { apt: Apartment; s: number }[]): NameSearch => {
    // 한 지역의 1·2·3단지는 번호 순서로 보여 준다
    const phases = hits.filter((x) => x.s === 99), onePlace = new Set(phases.map((x) => `${x.apt.region} ${x.apt.district}`)).size === 1;
    const phaseNo = (apt: Apartment) => Number(squashed(apt).match(/(\d+)(차|단지)$/)?.[1] || 0);
    // 같은 이름이 여러 지역에 있으면 큰 단지가 있는 지역부터 ("타워팰리스" → 강남 1차, 그다음 부산), 한 지역 안에서는 똑같은 이름부터
    const biggest = new Map<string, number>();
    for (const x of hits) if (x.s >= 99) biggest.set(x.apt.region, Math.max(biggest.get(x.apt.region) || 0, x.apt.household_count || 0));
    const placeSize = (x: { apt: Apartment; s: number }) => (x.s >= 99 ? biggest.get(x.apt.region) || 0 : -1);
    hits.sort((a, b) => placeSize(b) - placeSize(a) || b.s - a.s || (a.s === 99 && onePlace ? phaseNo(a.apt) - phaseNo(b.apt) : 0) || (a.s >= 80 ? 0 : a.apt.name.length - b.apt.name.length) || (b.apt.household_count || 0) - (a.apt.household_count || 0));
    // "부산 자이"는 지역+브랜드지만, "힐스테이트 고덕"처럼 적은 말이 이름에 그대로 있으면 특정 단지로 본다
    const specific = !brandOnly || (regionHits.length > 0 && hits[0].s >= 80);
    // 이름이 똑같은 단지가 있으면, 글자가 중간에 섞인 다른 단지("은마" → "남양은마")는 뺀다
    const rows = specific && hits[0].s >= 99 ? hits.filter((x) => x.s >= 90 || x.s === 75) : hits;
    return { matches: dedupe(rows.map((x) => x.apt)), regionWords: regionHits, nameWords, specific };
  };
  const pool = apartments.filter((apt) => regionHits.every((w) => inRegionWord(apt, w) || squashed(apt).includes(squashName(w))));
  for (const drop of [(s: string) => s, noJugong]) {
    let hits = pool.map((apt) => ({ apt, s: score(apt, drop) })).filter((x) => x.s > 0);
    // "동탄역롯데캐슬"은 단지 이름, "잠실역"은 장소다. 장소 낱말이 있으면 적은 말이 이름에 통째로 들어간 단지만 인정한다.
    if (place) hits = hits.filter((x) => x.s >= (words.some((w) => PURE_PLACE.test(w)) && words.length === 1 ? 100 : 80));
    if (hits.length) return finish(hits);
  }
  if (place) return none(null);
  // 지역을 붙여 쓴 이름 ("울산문수로아이파크" → 울산 + 문수로아이파크)
  for (let n = 0; n < nameWords.length; n++) {
    const split = splitRegionPrefix(nameWords[n], regions);
    if (!split) continue;
    const next = searchByName([...regionHits, split[0], split[1], ...nameWords.filter((_, i) => i !== n)].join(" "), apartments);
    if (next.matches?.length) return next;
    if (next.regionWords.length) return { ...next, matches: [] };
  }
  const near = similarNames(words.join(""), apartments);
  if (near.length) return { matches: near, regionWords: regionHits, nameWords, specific: true, similar: true };
  return none([]);
}

/** 자동완성: 글자를 다 적지 않아도 이름이 맞는 단지를 비슷한 순서로 돌려준다. */
export function suggestApartments(input: string, apartments: Apartment[], limit = 8): Apartment[] {
  const rawQuery = NICKNAMES[input.trim()] || input;
  const q = squashName(rawQuery.slice(0, 40));
  if (q.length < 2) return [];
  const newTown = mokdongNewTown(rawQuery, apartments);
  if (newTown.length) return newTown; // 14개 단지를 모두 보여 준다
  const rank = (name: string) => (name === q ? 4 : noPhase(name) === q ? 3 : name.startsWith(q) ? 2 : name.includes(q) ? 1 : 0);
  const direct = apartments.map((apt) => ({ apt, s: rank(squashed(apt)) })).filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || (b.apt.household_count || 0) - (a.apt.household_count || 0) || a.apt.name.length - b.apt.name.length);
  // 검색 결과와 자동완성의 순서를 맞춘다 (같은 이름의 1·2·3단지)
  const exact = direct[0]?.s >= 3 ? searchByName(rawQuery, apartments).matches || [] : [];
  const rows = [...exact.filter((apt) => direct.some((x) => x.s >= 3 && x.apt === apt)), ...direct.map((x) => x.apt)].filter((apt, i, all) => all.indexOf(apt) === i);
  if (rows.length < limit) {
    // "전주에코"처럼 지역을 붙여 적은 경우도 함께 찾는다
    const split = rawQuery.trim().includes(" ") ? null : splitRegionPrefix(q, regionWordSet(apartments));
    const more = searchByName(split ? split.join(" ") : rawQuery, apartments);
    if (more.specific || !rows.length) for (const apt of more.matches || []) if (!rows.includes(apt)) rows.push(apt);
  }
  return dedupe(rows).slice(0, limit);
}
