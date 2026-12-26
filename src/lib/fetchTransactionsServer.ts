/* eslint-disable @typescript-eslint/no-explicit-any */
import { normalizeAptName } from "./normalizeAptName";
import { getApartmentIdsForCanonicalId } from "./apartments";
import { getApartmentTransactionsFromDatabase } from "./transactionDatabase";
import { matchesSiteArchive } from "./transactionSites";

// 서버 메모리 캐시 (R2 적재 중인 거래가 30초 내 반영되도록 짧게 유지)
interface ServerCacheEntry {
  trades: any[];
  rents: any[];
  coverageAvailable?: boolean;
  coverageComplete?: boolean;
  timestamp: number;
}
const serverTransactionsCache = new Map<string, ServerCacheEntry>();
const CACHE_TTL_MS = 1000 * 30; // 30초 (R2 적재 중인 거래도 빠르게 반영)

const COMMON_KEYWORDS = [
  "펜테리움", "리버테라스", "아이비플레이스", "메이플타운", "에일린의뜰",
  "신안인스빌", "퍼스트리버", "퍼스트포레", "리버파크", "리버팰리스",
  "유승한내들", "골든뷰", "리버펠리체", "황금산", "폴라리스", "더퍼스트",
  "유보라마크뷰", "해링턴타워", "해링턴플레이스", "효성해링턴",
  "반도유보라", "한강반도유보라", "힐스테이트", "롯데캐슬", "아이파크",
  "e편한세상", "이편한세상", "자이", "센트레빌", "해모로", "더휴", "푸르지오",
  "아너스빌", "래미안", "아크로", "디에이치", "센트럴",
  "더샵", "sk뷰", "호반써밋", "호반베르디움", "호반리젠시빌",
  "두산위브", "서희스타힐스", "한신더휴", "지웰", "엘크루", "엘시티",
  "동원베네스트", "신동아파밀리에", "금호어울림", "포레나", "꿈에그린",
  "대우이안", "대우푸르지오", "우방아이유쉘", "중흥에스클래스",
  "부영", "사랑으로", "플루리움", "한양수자인", "주공", "우미린",
  "신명", "낙천대", "롯데낙천대", "제일", "창조", "동양",
];

function extractKeywords(name: string): Set<string> {
  let cleaned = normalizeAptName(name);
  cleaned = cleaned.replace(/금강펜테리움/g, "펜테리움");
  cleaned = cleaned.replace(/이편한세상|자연앤e편한세상/g, "e편한세상");

  const words = new Set<string>();
  for (const kw of COMMON_KEYWORDS) {
    const nKw = normalizeAptName(kw);
    if (nKw.length >= 2 && cleaned.includes(nKw)) {
      words.add(nKw);
    }
  }

  return words;
}

function cleanAptNameForMatch(name: string): string {
  let cleaned = name.replace(/\([^)]*\)/g, ""); // 괄호 내 모든 내용 (지번 910-5, 201동, 상가동 등) 먼저 제거
  cleaned = cleaned.replace(/\d{1,4}동(?=$|[^가-힣])/g, ""); // 202동 등 건물 동 번호 제거
  cleaned = normalizeAptName(cleaned);
  return cleaned;
}

function extractAptNums(norm: string): string[] {
  return norm.match(/\d{1,3}/g) || [];
}

function stripRegionAndDong(norm: string, region = "", district = ""): string {
  let res = norm;
  if (district) {
    const regParts = region.replace(/[\s\-_]/g, "").split(/(특별시|광역시|특별자치시|도|시|군|구)/);
    const distParts = district.replace(/[\s\-_]/g, "").split(/(구|동|읍|면|리)/);
    for (const p of regParts) {
      if (res.startsWith(p)) res = res.slice(p.length);
    }
    for (const p of distParts) {
      if (res.startsWith(p)) res = res.slice(p.length);
    }
    res = res.replace(/^(지금동|지금|도농동|도농|다산동|다산|토평동|토평|교문동|교문|가운동|가운|신도시)/, "");
  }
  return res;
}

const DISTINCT_SUB_NAMES = [
  "스카이뷰", "어반포레", "장자마을", "검배마을", "아름마을", "꽃뫼마을", "상록",
  "메이플타운", "리버테라스", "아이비파크", "아이비플레이스", "퍼스트리버", "퍼스트포레",
  "골든뷰", "리버펠리체", "황금산", "폴라리스", "더퍼스트", "유보라마크뷰", "해링턴타워",
  "해링턴플레이스", "효성해링턴", "에일린의뜰", "센트럴파크", "파크뷰", "레이크",
  "한강", "낙천대"
];

export function isAptNameMatch(
  targetName: string,
  candidateName: string,
  targetRegion = "",
  targetDistrict = "",
  candidateUmd = ""
): boolean {
  if (!targetName || !candidateName) return false;

  // 1. 법정동 필터
  if (targetDistrict && candidateUmd) {
    const cleanDist = targetDistrict.replace(/[\s0-9]/g, "").replace(/(동|읍|면|리)$/, "");
    const cleanUmd = candidateUmd.replace(/[\s0-9]/g, "").replace(/(동|읍|면|리)$/, "");

    if (cleanDist.length >= 1 && cleanUmd.length >= 1) {
      const isDasanArea =
        (targetDistrict.includes("다산") || targetDistrict.includes("지금") || targetDistrict.includes("가운")) &&
        (candidateUmd.includes("다산") || candidateUmd.includes("지금") || candidateUmd.includes("가운"));

      if (!isDasanArea) {
        const distInUmd = candidateUmd.includes(cleanDist);
        const umdInDist = targetDistrict.includes(cleanUmd);
        if (!distInUmd && !umdInDist) {
          return false;
        }
      }
    }
  }

  const tNorm = cleanAptNameForMatch(targetName);
  const cNorm = cleanAptNameForMatch(candidateName);

  // 2. 고유 서브명칭 불일치 시 매칭 거부
  for (const sub of DISTINCT_SUB_NAMES) {
    const inT = tNorm.includes(sub);
    const inC = cNorm.includes(sub);
    if (inT !== inC) return false;
  }

  // 3. 완전 일치
  if (tNorm === cNorm) return true;

  const tStripped = stripRegionAndDong(tNorm, targetRegion, targetDistrict);
  const cStripped = stripRegionAndDong(cNorm, targetRegion, candidateUmd);

  if (tStripped === cStripped) return true;
  if (tStripped === cNorm || cStripped === tNorm) return true;

  // 4. 차수/단지 번호 엄격 대조 (단지 번호 유무 불일치 시 절대 매칭 거부)
  const tNums = extractAptNums(tNorm);
  const cNums = extractAptNums(cNorm);
  if (tNums.length > 0 || cNums.length > 0) {
    if (tNums.join(",") !== cNums.join(",")) {
      return false;
    }
  }

  // 5. 키워드 Jaccard 유사도
  const tKws = extractKeywords(targetName);
  const cKws = extractKeywords(candidateName);

  if (tKws.size > 0 && cKws.size > 0) {
    let intersectionCount = 0;
    tKws.forEach((kw) => {
      if (cKws.has(kw)) intersectionCount++;
    });
    const unionCount = new Set([...Array.from(tKws), ...Array.from(cKws)]).size;
    const similarity = intersectionCount / unionCount;

    if (intersectionCount >= 2 || similarity >= 0.4) {
      if (intersectionCount === 1) {
        if (!tNorm.includes(cNorm) && !cNorm.includes(tNorm) && !tStripped.includes(cStripped) && !cStripped.includes(tStripped)) {
          return false;
        }
      }
      return true;
    }
  }

  // 6. 순수 명칭 포함 관계
  if (tStripped.length >= 2 && cStripped.length >= 2) {
    const pureT = tStripped.replace(/(아파트|맨션|타운|빌리지|연립|주택|빌라)$/, "");
    const pureC = cStripped.replace(/(아파트|맨션|타운|빌리지|연립|주택|빌라)$/, "");

    if (pureT.length >= 2 && pureT === pureC) {
      if (tNums.length === 0 && cNums.length === 0) return true;
      if (tNums.join(",") === cNums.join(",")) return true;
    }

    if (pureT.length >= 3 && pureC.length >= 3) {
      if (pureT.includes(pureC) || pureC.includes(pureT)) {
        if (tNums.length === 0 && cNums.length === 0) return true;
        if (tNums.join(",") === cNums.join(",")) return true;
      }
    }
  }

  return false;
}

// 지번 정규화: "0110-0001" -> "110-1", "110-0" -> "110", "산 14-2" -> "산14-2"
export function normalizeJibun(raw: string): string {
  if (!raw) return "";
  let s = raw.trim().replace(/\s+/g, "");
  const isSan = s.startsWith("산");
  if (isSan) s = s.slice(1);

  const parts = s.split("-");
  const bon = parseInt(parts[0], 10);
  if (isNaN(bon)) return raw.trim();

  let bu = parts.length > 1 ? parseInt(parts[1], 10) : 0;
  if (isNaN(bu)) bu = 0;

  const res = bu > 0 ? `${bon}-${bu}` : `${bon}`;
  return isSan ? `산${res}` : res;
}

/**
 * 4중 복합 키 (법정동 + 지번 + 건축년도 + 단지명) 종합 실거래 매칭 함수
 * 1순위: 지번 + 법정동 일치 (행정 표준 고유 식별)
 * 2순위: 텍스트 및 서브브랜드 정밀 대조 폴백
 */
export function isTransactionMatch(
  target: { name: string; region?: string; district?: string; umd_nm?: string; jibun?: string; built_year?: number | null },
  candidate: { aptNm: string; umdNm: string; jibun?: string; buildYear?: number }
): boolean {
  if (!target || !candidate) return false;

  const candUmd = candidate.umdNm || "";
  const targetDist = target.umd_nm || target.district || "";

  // 1. 법정동 일치 여부 확인
  let isDongMatch = false;
  if (!targetDist || !candUmd) {
    isDongMatch = true;
  } else {
    const cleanDist = targetDist.replace(/[\s0-9]/g, "").replace(/(동|읍|면|리)$/, "");
    const cleanUmd = candUmd.replace(/[\s0-9]/g, "").replace(/(동|읍|면|리)$/, "");
    if (cleanDist.length >= 1 && cleanUmd.length >= 1) {
      isDongMatch = candUmd.includes(cleanDist) || targetDist.includes(cleanUmd);
    } else {
      isDongMatch = true;
    }
  }

  // 2. [1순위] 지번 기반 매칭 (Golden Standard)
  const normTargetJibun = normalizeJibun(target.jibun || "");
  const normCandJibun = normalizeJibun(candidate.jibun || "");

  if (isDongMatch && normTargetJibun && normCandJibun && normTargetJibun === normCandJibun) {
    // 지번과 동이 일치할 때, 건축년도 검증 (동일 지번 내 상이한 단지 구분)
    const tYear = target.built_year || 0;
    const cYear = candidate.buildYear || 0;
    if (tYear > 0 && cYear > 0 && Math.abs(tYear - cYear) > 4) {
      const tNorm = cleanAptNameForMatch(target.name);
      const cNorm = cleanAptNameForMatch(candidate.aptNm);
      if (tNorm.includes(cNorm) || cNorm.includes(tNorm)) {
        return true;
      }
      return false;
    }
    return true;
  }

  // 3. [2순위] 지번 부재 또는 미일치 시 단지명 텍스트 기반 매칭 폴백
  return isAptNameMatch(target.name, candidate.aptNm, target.region || "", targetDist, candUmd);
}

/**
 * 서버 사이드에서 실거래 데이터를 0ms로 사전 조회하여 클라이언트에 즉시 전달
 * - 페이지 전환 딜레이를 최소화하면서 국토부 실거래 데이터만 표출
 */
export async function getTransactionsForApartment(apt: any, months = 60): Promise<{ trades: any[]; rents: any[]; coverageAvailable: boolean; coverageComplete: boolean }> {
  if (!apt || !apt.name) return { trades: [], rents: [], coverageAvailable: false, coverageComplete: false };

  const district = apt.district || "";
  const aptName = apt.name || "";

  // 1. 서버 인메모리 캐시 확인 (0ms 즉시 반환)
  const cacheKey = `${apt.id || aptName}_${aptName.trim().toLowerCase()}_${district.trim().toLowerCase()}_${months}`;
  const cached = serverTransactionsCache.get(cacheKey);
  const nowTime = Date.now();
  if (cached && (nowTime - cached.timestamp < CACHE_TTL_MS)) {
    return {
      trades: cached.trades,
      rents: cached.rents,
      coverageAvailable: Boolean(cached.coverageAvailable),
      coverageComplete: Boolean(cached.coverageComplete),
    };
  }

  // 부분 적재 중인 데이터도 R2에서 즉시 표시하고, 60개월 전체 완료 여부만 별도로 전달합니다.
  if (apt.id) {
    const databaseResult = await getApartmentTransactionsFromDatabase(
      apt.id,
      months,
      apt,
      getApartmentIdsForCanonicalId(apt.id),
      matchesSiteArchive
    );
    // A partial/missing coverage manifest must not suppress records already in R2.
    if (databaseResult.ok) {
      serverTransactionsCache.set(cacheKey, {
        trades: databaseResult.trades,
        rents: databaseResult.rents,
        coverageAvailable: databaseResult.coverageAvailable,
        coverageComplete: databaseResult.coverageComplete,
        timestamp: nowTime,
      });
      return {
        trades: databaseResult.trades,
        rents: databaseResult.rents,
        coverageAvailable: databaseResult.coverageAvailable,
        coverageComplete: databaseResult.coverageComplete,
      };
    }
  }

  // 거래 원본은 R2에서만 조회합니다.
  return { trades: [], rents: [], coverageAvailable: false, coverageComplete: false };
}
