import "server-only";
import { unstable_cache } from "next/cache";
import { APARTMENTS_DATA, APARTMENT_ID_ALIASES, type Apartment } from "@/lib/apartments";
import { resolveLawdCode, type MarkerPrices } from "@/lib/markerPriceLogic";
import { getR2MarkerPriceIndex } from "@/lib/r2TransactionArchive";
import { isSparseApt } from "@/lib/sparseApts";

export const SITEMAP_PAGE_SIZE = 10_000;

/** code: 주소에 쓰는 대표 코드, codes: 이 지역의 가격 색인 코드 전부 */
export type Region = { code: string; codes: string[]; sido: string; name: string; apts: Apartment[] };

/** 시·군·구별 단지. 먼저 법정동 코드 5자리로 묶고, 행정구역 개편으로 코드가 둘인 같은 이름의 구("화성시 동탄구"·"화성동탄구" 등)는 단지가 많은 쪽으로 합친다. */
export const REGIONS: Region[] = (() => {
  const byCode = new Map<string, Apartment[]>();
  for (const apt of APARTMENTS_DATA) {
    if (APARTMENT_ID_ALIASES[apt.id]) continue;
    // Preserve public URLs based on legal districts while reading the actual transaction shards.
    const code = resolveLawdCode({...apt,sgg_cd:undefined}) || resolveLawdCode(apt);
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
  for(const r of merged.values()) r.codes=[...new Set(r.apts.map(a=>resolveLawdCode(a)).filter(Boolean))];
  return [...merged.values()].sort((a, b) => a.name.localeCompare(b.name, "ko"));
})();

export const findRegion = (code: string) => REGIONS.find((r) => r.code === code) || null;
const MAIN_CODE = new Map(REGIONS.flatMap(r=>r.apts.map(a=>[a.id,r.code] as const)));

/** 단지가 속한 지역 페이지 코드 */
export function regionCodeOf(apt: Record<string, unknown>): string | null {
  return MAIN_CODE.get(String(apt.id)) || null;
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
export const getRegionPrices = unstable_cache(async (codes: string[]): Promise<RegionPrices> => readPrices(codes), ["region-prices-v2"], { revalidate: 86400 });

export function lastDealDate(price: MarkerPrices | null | undefined): string {
  return [price?.sale?.dealDate, price?.jeonse?.dealDate, price?.wolse?.dealDate].filter(Boolean).sort().at(-1) || "";
}

/** 사이트맵에 넣을 단지와 마지막 거래일. 저장소를 못 읽은 지역이 있으면 오류를 내서 목록이 줄어든 사이트맵이 나가지 않게 한다. */
async function collectSitemapApartments() {
  const picked = new Map<string, string>();
  const queue = [...REGIONS];
  await Promise.all(Array.from({ length: 20 }, async () => {
    for (let region = queue.pop(); region; region = queue.pop()) {
      const prices = await readPrices(region.codes);
      for (const { id } of region.apts) {
        const lastmod = lastDealDate(prices[id]);
        if (lastmod && lastmod > (picked.get(id) || "")) picked.set(id, lastmod);
      }
    }
  }));
  if (!picked.size) throw new Error("전국 단지 거래 색인이 비어 있습니다.");
  return [...picked.keys()].sort().map(id => ({ id, lastmod: picked.get(id)! }));
}

// 같은 서버에서 인덱스와 분할 파일을 연달아 요청하면 전국 조회 결과를 재사용한다.
let snapshot: { expires: number; rows: ReturnType<typeof collectSitemapApartments> } | undefined;
export function getSitemapApartments() {
  if (snapshot && snapshot.expires > Date.now()) return snapshot.rows;
  const rows = collectSitemapApartments().catch(error => {
    if (snapshot?.rows === rows) snapshot = undefined;
    throw error;
  });
  snapshot = { expires: Date.now() + 600_000, rows };
  return rows;
}

/** 사이트맵에 넣을 단지. 단지 페이지의 noindex와 같은 기준으로 거래가 한두 건뿐인 소규모 단지를 뺀다. */
export async function getIndexableApartments() {
  return (await getSitemapApartments()).filter((a) => !isSparseApt(a.id, a.lastmod));
}
