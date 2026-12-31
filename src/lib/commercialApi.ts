/**
 * 단지 주변 점포: 카카오 로컬의 업종별 장소 검색.
 * 개수는 카카오가 알려 주는 전체 수(total_count)를 쓰고, 목록은 업종마다 가까운 15곳까지 받는다.
 */
import type { IndustryCategoryCode, IndustryDistributionItem } from "@/types/commercialDistrict";

const CATEGORIES: { code: string; group: IndustryCategoryCode; name: string }[] = [
  { code: "FD6", group: "Q", name: "음식점" },
  { code: "CE7", group: "Q", name: "카페" },
  { code: "HP8", group: "H", name: "병원" },
  { code: "PM9", group: "H", name: "약국" },
  { code: "AC5", group: "I", name: "학원" },
  { code: "CS2", group: "D", name: "편의점" },
  { code: "MT1", group: "D", name: "대형마트" },
  { code: "BK9", group: "K", name: "은행" },
];

export interface NearbyStore {
  bizesId: string;
  bizesNm: string;
  indsLclsCd: IndustryCategoryCode;
  indsMclsNm: string;
  indsSclsNm: string;
  location: { roadAddress: string };
  distanceM: number;
}
export interface NearbyStores { total: number; distribution: IndustryDistributionItem[]; stores: NearbyStore[] }

type KakaoPlace = { id: string; place_name: string; category_name?: string; road_address_name?: string; address_name?: string; distance?: string };

/** 한 업종이라도 못 받으면 개수가 틀리므로 null을 돌려준다. */
export async function fetchNearbyStores(lat: number, lng: number, radiusM: number): Promise<NearbyStores | null> {
  const key = (process.env.KAKAO_REST_API_KEY || "").trim();
  if (!key) return null;
  const radius = Math.min(20000, Math.max(100, Math.round(radiusM)));
  try {
    const parts = await Promise.all(CATEGORIES.map(async (cat) => {
      const res = await fetch(`https://dapi.kakao.com/v2/local/search/category.json?category_group_code=${cat.code}&x=${lng}&y=${lat}&radius=${radius}&size=15&sort=distance`, {
        headers: { Authorization: `KakaoAK ${key}` },
        next: { revalidate: 86400 },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) throw new Error(`${cat.code} ${res.status}`);
      const data = (await res.json()) as { meta: { total_count: number }; documents: KakaoPlace[] };
      return { cat, count: data.meta.total_count, places: data.documents };
    }));
    const total = parts.reduce((sum, p) => sum + p.count, 0);
    const counts = new Map<IndustryCategoryCode, number>();
    for (const p of parts) counts.set(p.cat.group, (counts.get(p.cat.group) ?? 0) + p.count);
    return {
      total,
      distribution: [...counts].map(([code, count]) => ({ code, count, ratio: total ? Math.round((count / total) * 100) : 0 })).sort((a, b) => b.count - a.count),
      stores: parts.flatMap(({ cat, places }) => places.map((d) => ({
        bizesId: `kakao-${d.id}`,
        bizesNm: d.place_name,
        indsLclsCd: cat.group,
        indsMclsNm: d.category_name?.split(">").pop()?.trim() || cat.name,
        indsSclsNm: cat.name,
        location: { roadAddress: d.road_address_name || d.address_name || "" },
        distanceM: Number(d.distance) || 0,
      }))).sort((a, b) => a.distanceM - b.distanceM),
    };
  } catch (error) {
    console.warn("[NearbyStores]", error instanceof Error ? error.message : error);
    return null;
  }
}
