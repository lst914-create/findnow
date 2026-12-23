import type { Apartment } from "@/lib/apartments";
import { hasExplicitPlaceSignal } from "./searchGeoHelper";

/** 자주 쓰는 단지 별명 */
const NICKNAMES: Record<string, string> = {
  마래푸: "마포래미안푸르지오", 아리팍: "아크로리버파크", 래대팰: "래미안대치팰리스", 원베일리: "래미안원베일리", 올팍포: "올림픽파크포레온",
  헬리오: "헬리오시티", 경자: "경희궁자이", 반자: "반포자이", 고래힐: "고덕래미안힐스테이트", 고그: "고덕그라시움", 엘리트: "잠실엘스",
};
/** 단지 이름에 흔히 들어가는 브랜드·건설사. 같은 글자의 동 이름(삼성동 등)이 있어도 이름으로 본다. */
const BRANDS = /^(자이|래미안|푸르지오|힐스테이트|아이파크|더샵|이편한세상|e편한세상|롯데캐슬|두산|현대|삼성|한신|우성|쌍용|대림|벽산|주공|한양|극동|동아|신동아|부영|금호|코오롱|엘스|리센츠)$/i;
const SIDO = ["서울", "경기", "인천", "부산", "대구", "대전", "광주", "울산", "세종", "강원", "충북", "충남", "전북", "전남", "경북", "경남", "제주"];
const FULL_SIDO: Record<string, string> = { 서울시: "서울", 서울특별시: "서울", 경기도: "경기", 인천시: "인천", 부산시: "부산", 대구시: "대구", 대전시: "대전", 광주광역시: "광주", 울산시: "울산", 세종시: "세종", 강원도: "강원", 충청북도: "충북", 충청남도: "충남", 전라북도: "전북", 전라남도: "전남", 경상북도: "경북", 경상남도: "경남", 제주도: "제주" };

export const squashName = (name: string) => name.toLowerCase().replace(/[\s()\-·,.]/g, "").replace(/아파트/g, "").replace(/이편한세상/g, "e편한세상");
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
  if (SIDO.includes(w) && apt.region.startsWith(w)) return true;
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
}

/** 검색어에서 지역 낱말과 단지 이름 낱말을 나눠, 이름이 맞는 단지를 찾는다. */
export function searchByName(rawQuery: string, apartments: Apartment[]): NameSearch {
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
  if (!nameWords.length || hasExplicitPlaceSignal(rawQuery)) return { matches: null, regionWords: regionHits, nameWords };

  const keys = nameWords.map(squashName).filter((k) => k.length >= 2);
  if (!keys.length) return { matches: null, regionWords: regionHits, nameWords };
  const full = squashName([...regionHits, ...nameWords].join(""));
  const joined = keys.join("");
  const score = (apt: Apartment, drop: (s: string) => string) => {
    const name = drop(squashName(apt.name)), f = drop(full), j = drop(joined);
    if (!name || !j) return 0;
    if (name === f || name === j) return 100;
    if (name.startsWith(f)) return 90;
    if (name.includes(f)) return 80;
    return keys.every((k) => name.includes(drop(k)) && drop(k)) ? (name.startsWith(j) ? 75 : 70) : 0;
  };
  const pool = apartments.filter((apt) => regionHits.every((w) => inRegionWord(apt, w) || squashName(apt.name).includes(squashName(w))));
  for (const drop of [(s: string) => s, noJugong]) {
    const hits = pool.map((apt) => ({ apt, s: score(apt, drop) })).filter((x) => x.s > 0);
    if (hits.length) {
      return {
        matches: hits.sort((a, b) => b.s - a.s || a.apt.name.length - b.apt.name.length || (b.apt.household_count || 0) - (a.apt.household_count || 0)).map((x) => x.apt),
        regionWords: regionHits, nameWords,
      };
    }
  }
  return { matches: [], regionWords: regionHits, nameWords };
}
