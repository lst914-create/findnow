/**
 * 서버 전용 지역정보(TourAPI 4.0) R2 증분 동기화 모듈
 * - node:crypto / node:zlib를 사용하는 R2 모듈을 클라이언트 번들에서 분리
 */
import { findLawdCode } from "@/lib/publicDataApi";
import {
  getR2JsonObject,
  isR2TransactionArchiveConfigured,
  putR2JsonObject,
} from "@/lib/r2TransactionArchive";
import {
  fetchKakaoPlaces,
  fetchTourApiPlaces,
  getFallbackRegionalPlaces,
  getTourApiKey,
  mapTourItemToPlace,
  stripHtmlTags,
  type RegionalCategory,
  type RegionalPlace,
} from "@/lib/regionalApi";

const TOUR_API_BASE = "https://apis.data.go.kr/B551011/KorService2";
const R2_REGIONAL_SYNC_TTL_MS = 24 * 60 * 60 * 1000; // 하루 한 번 R2 동기화 확인

interface R2RegionalCache {
  version: number;
  lawdCode: string;
  region: string;
  syncedAt: string;
  latestModifiedTime: string;
  items: RegionalPlace[];
}

const serverRegionalCache = new Map<string, { data: RegionalPlace[]; timestamp: number }>();
const CACHE_TTL_MS = 10 * 60 * 1000;

function resolveRegionLawdCode(region: string): string {
  if (!region || region === "전체") return "11680";
  const cleaned = region.replace("세종시 전체", "").trim();
  const parts = cleaned.split(/\s+/);
  const found =
    findLawdCode(cleaned) ||
    findLawdCode(parts[0] || "", parts.slice(1).join(" "));
  return found?.code || "";
}

async function fetchTourApiOverview(contentId: string, encodedKey: string): Promise<string | undefined> {
  try {
    const url = `${TOUR_API_BASE}/detailCommon2?serviceKey=${encodedKey}&contentId=${encodeURIComponent(
      contentId
    )}&MobileOS=ETC&MobileApp=Chajwo&_type=json`;
    const res = await fetch(url, { headers: { Accept: "application/json" } });
    if (!res.ok) return undefined;
    const json = await res.json();
    const item = json.response?.body?.items?.item?.[0];
    return stripHtmlTags(item?.overview);
  } catch {
    return undefined;
  }
}

/** 음식점 소개정보(detailIntro2)에서 영업시간·쉬는 날을 가져온다. */
async function fetchTourApiFoodHours(contentId: string, encodedKey: string): Promise<{ openTime?: string; restDate?: string } | null> {
  try {
    const url = `${TOUR_API_BASE}/detailIntro2?serviceKey=${encodedKey}&contentId=${encodeURIComponent(
      contentId
    )}&contentTypeId=39&MobileOS=ETC&MobileApp=Chajwo&_type=json`;
    const res = await fetch(url, { headers: { Accept: "application/json" } });
    if (!res.ok) return null;
    const json = await res.json();
    const raw = json.response?.body?.items?.item;
    const item = Array.isArray(raw) ? raw[0] : raw;
    if (!item) return null;
    const clean = (v: unknown) => stripHtmlTags(String(v || "").replace(/<br\s*\/?>/gi, " / "))?.trim() || undefined;
    return { openTime: clean(item.opentimefood), restDate: clean(item.restdatefood) };
  } catch {
    return null;
  }
}

/**
 * 시군구 단위 TourAPI areaBasedSyncList2 동기화 + Cloudflare R2 영구 캐시
 */
export async function syncTourApiRegion(
  lawdCode: string,
  regionLabel: string,
  forceRefresh = false
): Promise<RegionalPlace[]> {
  if (!lawdCode || lawdCode.length < 5) return [];
  const r2Key = `regional/tourapi/v1/${lawdCode}.json.gz`;
  const r2Enabled = isR2TransactionArchiveConfigured();

  let existingCache: R2RegionalCache | null = null;
  if (r2Enabled) {
    try {
      existingCache = await getR2JsonObject<R2RegionalCache | null>(r2Key, null);
    } catch {
      existingCache = null;
    }
  }

  if (
    !forceRefresh &&
    existingCache &&
    existingCache.items.length > 0 &&
    Date.now() - Date.parse(existingCache.syncedAt) < R2_REGIONAL_SYNC_TTL_MS
  ) {
    return existingCache.items;
  }

  const serviceKey = getTourApiKey();
  if (!serviceKey) return existingCache?.items || [];

  const encodedKey = encodeURIComponent(serviceKey);
  const lDongRegnCd = lawdCode.slice(0, 2);
  const lDongSignguCd = lawdCode.slice(2, 5);

  try {
    const syncUrl = `${TOUR_API_BASE}/areaBasedSyncList2?serviceKey=${encodedKey}&lDongRegnCd=${lDongRegnCd}&lDongSignguCd=${lDongSignguCd}&numOfRows=100&pageNo=1&MobileOS=ETC&MobileApp=Chajwo&_type=json&arrange=C`;
    const res = await fetch(syncUrl, {
      headers: { Accept: "application/json" },
      cache: "no-store",
    });

    if (!res.ok) return existingCache?.items || [];

    const json = await res.json();
    const rawItems = json.response?.body?.items?.item || [];
    const list: any[] = Array.isArray(rawItems) ? rawItems : [rawItems];

    const prevMap = new Map<string, RegionalPlace>(
      (existingCache?.items || []).map((p) => [p.id, p])
    );

    const allowedTypes = new Set(["12", "14", "15", "28", "38", "39"]);
    const nextPlaces: RegionalPlace[] = [];
    const needDetailIds: { index: number; contentId: string }[] = [];
    const needHoursIds: { index: number; contentId: string }[] = [];

    for (const item of list) {
      if (!item || !item.contentid) continue;
      if (String(item.showflag) === "0") continue;
      const ctId = String(item.contenttypeid || "");
      if (!allowedTypes.has(ctId)) continue;

      const place = mapTourItemToPlace(item);
      const prev = prevMap.get(place.id);
      if (prev && prev.modifiedTime === place.modifiedTime && prev.description) {
        place.description = prev.description;
      } else if (place.category !== "food" && needDetailIds.length < 15) {
        needDetailIds.push({ index: nextPlaces.length, contentId: String(item.contentid) });
      }
      // 음식점 영업시간: 바뀌지 않은 곳은 이전 값을 쓰고, 처음 보는 곳만 한 번에 최대 30곳 조회
      if (place.category === "food") {
        if (prev?.hoursChecked && prev.modifiedTime === place.modifiedTime) {
          place.openTime = prev.openTime;
          place.restDate = prev.restDate;
          place.hoursChecked = true;
        } else if (needHoursIds.length < 30) {
          needHoursIds.push({ index: nextPlaces.length, contentId: String(item.contentid) });
        }
      }
      nextPlaces.push(place);
    }

    if (needDetailIds.length > 0) {
      await Promise.all(
        needDetailIds.map(async ({ index, contentId }) => {
          const overview = await fetchTourApiOverview(contentId, encodedKey);
          if (overview && nextPlaces[index]) {
            nextPlaces[index].description = overview;
          }
        })
      );
    }

    if (needHoursIds.length > 0) {
      await Promise.all(
        needHoursIds.map(async ({ index, contentId }) => {
          const hours = await fetchTourApiFoodHours(contentId, encodedKey);
          if (hours && nextPlaces[index]) Object.assign(nextPlaces[index], hours, { hoursChecked: true });
        })
      );
    }

    if (r2Enabled && nextPlaces.length > 0) {
      const latestModifiedTime = nextPlaces
        .map((p) => p.modifiedTime || "")
        .sort()
        .pop() || "";
      const payload: R2RegionalCache = {
        version: 1,
        lawdCode,
        region: regionLabel,
        syncedAt: new Date().toISOString(),
        latestModifiedTime,
        items: nextPlaces,
      };
      await putR2JsonObject(r2Key, payload).catch(() => {});
    }

    return nextPlaces;
  } catch {
    return existingCache?.items || [];
  }
}

/**
 * 일일 크론용: 최근 수정/추가된 전국 TourAPI 항목만 조회해 해당 시군구 R2 캐시를 즉시 최신화
 */
export async function syncRecentModifiedTourPlaces(): Promise<{
  scanned: number;
  updatedRegions: number;
}> {
  const serviceKey = getTourApiKey();
  if (!serviceKey || !isR2TransactionArchiveConfigured()) {
    return { scanned: 0, updatedRegions: 0 };
  }

  const encodedKey = encodeURIComponent(serviceKey);
  const url = `${TOUR_API_BASE}/areaBasedSyncList2?serviceKey=${encodedKey}&numOfRows=100&pageNo=1&MobileOS=ETC&MobileApp=Chajwo&_type=json&arrange=C`;
  const res = await fetch(url, { headers: { Accept: "application/json" }, cache: "no-store" });
  if (!res.ok) return { scanned: 0, updatedRegions: 0 };

  const json = await res.json();
  const rawItems = json.response?.body?.items?.item || [];
  const list: any[] = Array.isArray(rawItems) ? rawItems : [rawItems];

  const modifiedLawds = new Set<string>();
  for (const item of list) {
    if (item?.lDongRegnCd && item?.lDongSignguCd) {
      const code = `${item.lDongRegnCd}${item.lDongSignguCd}`;
      if (/^\d{5}$/.test(code)) modifiedLawds.add(code);
    }
  }

  let updatedRegions = 0;
  for (const code of [...modifiedLawds].slice(0, 20)) {
    const r2Key = `regional/tourapi/v1/${code}.json.gz`;
    const cached = await getR2JsonObject<R2RegionalCache | null>(r2Key, null).catch(() => null);
    if (cached) {
      await syncTourApiRegion(code, cached.region, true);
      updatedRegions++;
    }
  }

  return { scanned: list.length, updatedRegions };
}

/**
 * API 라우트(/api/regional)용 통합 장소 조회 (R2 TourAPI 동기화 + 카카오 로컬)
 */
export async function getRegionalPlacesWithR2Sync(
  region = "서울 강남구",
  category: RegionalCategory | "all" = "all",
  keyword = "",
  forceRefresh = false
): Promise<RegionalPlace[]> {
  const cacheKey = `${region}_${category}_${keyword}`;
  const now = Date.now();
  if (!forceRefresh && serverRegionalCache.has(cacheKey)) {
    const cached = serverRegionalCache.get(cacheKey)!;
    if (now - cached.timestamp < CACHE_TTL_MS) {
      return cached.data;
    }
  }

  const categoriesToFetch: RegionalCategory[] =
    category === "all"
      ? ["tourist", "facility", "special", "food"]
      : [category];

  const lawdCode = resolveRegionLawdCode(region);
  const tourRegionPlaces = !keyword && lawdCode
    ? await syncTourApiRegion(lawdCode, region, forceRefresh)
    : [];

  const fetchPromises = categoriesToFetch.map(async (cat) => {
    const kakaoPlaces = await fetchKakaoPlaces(region, cat, keyword);
    const tourPlaces = keyword
      ? await fetchTourApiPlaces(`${region} ${keyword}`, cat)
      : tourRegionPlaces.filter((p) => p.category === cat);

    const combined = [...tourPlaces];
    const seenNames = new Set(tourPlaces.map((p) => p.title.replace(/\s+/g, "")));

    for (const kp of kakaoPlaces) {
      const cleanName = kp.title.replace(/\s+/g, "");
      if (!seenNames.has(cleanName)) {
        seenNames.add(cleanName);
        combined.push(kp);
      }
    }

    return combined;
  });

  const placeArrays = await Promise.all(fetchPromises);
  let allPlaces = placeArrays.flat();

  if (allPlaces.length === 0) {
    allPlaces = getFallbackRegionalPlaces(region, category);
  }

  serverRegionalCache.set(cacheKey, { data: allPlaces, timestamp: now });
  return allPlaces;
}
