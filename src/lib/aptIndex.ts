import "server-only";
import { unstable_cache } from "next/cache";
import { APARTMENTS_DATA, APARTMENT_ID_ALIASES, type Apartment } from "@/lib/apartments";
import { resolveLawdCode, type MarkerPrices } from "@/lib/markerPriceLogic";
import { getR2MarkerPriceIndex } from "@/lib/r2TransactionArchive";

/**
 * 검색엔진에 단지 주소를 제출하는 단계. 색인이 잘 되는 것을 확인한 뒤 숫자만 올린다.
 * 1: 수도권 500세대 이상 + 최근 6개월 매매 + 세대수·준공연도·주소 확인된 단지 중 세대수가 많은 1,000곳
 * 2: 최근 6개월 안에 매매가 있는 전체 단지
 * 3: 최근 5년 안에 거래가 하나라도 있는 전체 단지
 */
export const SITEMAP_STAGE: 1 | 2 | 3 = 1;
const STAGE1_LIMIT = 1000;
const STAGE1_HOUSEHOLDS = 500;
export const SITEMAP_PAGE_SIZE = 10_000;

/** code: 주소에 쓰는 대표 코드, codes: 이 지역의 가격 색인 코드 전부 */
export type Region = { code: string; codes: string[]; sido: string; name: string; apts: Apartment[] };

/** 시·군·구별 단지. 먼저 법정동 코드 5자리로 묶고, 행정구역 개편으로 코드가 둘인 같은 이름의 구("화성시 동탄구"·"화성동탄구" 등)는 단지가 많은 쪽으로 합친다. */
export const REGIONS: Region[] = (() => {
  const byCode = new Map<string, Apartment[]>();
  for (const apt of APARTMENTS_DATA) {
    if (APARTMENT_ID_ALIASES[apt.id]) continue;
    const code = resolveLawdCode(apt);
    if (!code) continue;
    const list = byCode.get(code);
    if (list) list.push(apt);
    else byCode.set(code, [apt]);
  }
  const merged = new Map<string, Region>();
  for (const [code, apts] of [...byCode].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))) {
    const names = new Map<string, number>();
    for (const apt of apts) names.set(apt.region, (names.get(apt.region) || 0) + 1);
    const full = [...names].sort((a, b) => b[1] - a[1])[0][0];
    const [sido, ...rest] = full.split(" ");
    const name = rest.join(" ") || sido;
    const key = `${sido}|${name.replace(/시 (?=\S+구$)/, "")}`;
    const same = merged.get(key);
    if (same) {
      same.codes.push(code);
      same.apts.push(...apts);
    } else {
      merged.set(key, { code, codes: [code], sido, name, apts: [...apts] });
    }
  }
  return [...merged.values()].sort((a, b) => a.name.localeCompare(b.name, "ko"));
})();

export const findRegion = (code: string) => REGIONS.find((r) => r.code === code) || null;
const MAIN_CODE = new Map(REGIONS.flatMap((r) => r.codes.map((code) => [code, r.code] as const)));

/** 단지가 속한 지역 페이지 코드 */
export function regionCodeOf(apt: Record<string, unknown>): string | null {
  return MAIN_CODE.get(resolveLawdCode({ ...apt, region: apt.apiRegion || apt.region })) || null;
}

export type RegionPrices = Record<string, MarkerPrices | null>;

async function readPrices(codes: string[]): Promise<RegionPrices> {
  const indexes = await Promise.all(codes.map(async (code) => {
    const index = await getR2MarkerPriceIndex(code);
    if (!index) throw new Error(`가격 색인이 없습니다: ${code}`);
    return index.prices as RegionPrices;
  }));
  return Object.assign({}, ...indexes);
}

/** 지역의 단지별 최근 가격. 매일 실거래 수집 뒤 만들어지는 지도 가격 색인을 그대로 쓴다. */
export const getRegionPrices = unstable_cache(async (codes: string[]): Promise<RegionPrices> => readPrices(codes), ["region-prices-v1"], { revalidate: 86400 });

export function lastDealDate(price: MarkerPrices | null | undefined): string {
  return [price?.sale?.dealDate, price?.jeonse?.dealDate, price?.wolse?.dealDate].filter(Boolean).sort().at(-1) || "";
}

/** 사이트맵에 넣을 단지와 마지막 거래일. 저장소를 못 읽은 지역이 있으면 오류를 내서 목록이 줄어든 사이트맵이 나가지 않게 한다. */
export async function getSitemapApartments(stage: 1 | 2 | 3 = SITEMAP_STAGE): Promise<{ id: string; lastmod: string }[]> {
  const cutoff = new Date();
  cutoff.setMonth(cutoff.getMonth() - 6);
  const since = cutoff.toISOString().slice(0, 10);
  const regions = stage === 1 ? REGIONS.filter((r) => ["서울", "경기", "인천"].includes(r.sido)) : REGIONS;
  const picked: { id: string; lastmod: string; households: number }[] = [];
  const queue = [...regions];
  await Promise.all(Array.from({ length: 20 }, async () => {
    for (let region = queue.pop(); region; region = queue.pop()) {
      const prices = await readPrices(region.codes);
      for (const apt of region.apts) {
        const price = prices[apt.id];
        const lastmod = lastDealDate(price);
        if (!lastmod) continue;
        const households = Number(apt.household_count) || 0;
        const soldRecently = (price?.sale?.dealDate || "") >= since;
        if (stage < 3 && !soldRecently) continue;
        if (stage === 1 && !(households >= STAGE1_HOUSEHOLDS && apt.built_year && apt.district && (apt.jibun || apt.jibun_address || apt.road_address))) continue;
        picked.push({ id: apt.id, lastmod, households });
      }
    }
  }));
  picked.sort((a, b) => b.households - a.households || a.id.localeCompare(b.id));
  return (stage === 1 ? picked.slice(0, STAGE1_LIMIT) : picked).map(({ id, lastmod }) => ({ id, lastmod }));
}
