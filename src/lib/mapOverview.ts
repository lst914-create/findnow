import type { Apartment } from "@/lib/apartments";
import { isMappableName } from "@/lib/aptMarker";
import { COUNT_GRID, packApartments, packPrice, type MapOverview } from "@/lib/mapCatalogCodec";
import type { MarkerPrices } from "@/lib/markerPriceLogic";

export const MAP_OVERVIEW_KEY = "transactions/map-overview/v1.json.gz";
/** 지도를 넓게 볼 때(레벨 6 이상) 한 칸에 하나씩 보여 주는 칸 크기(도). 지도 화면과 같은 값을 써야 한다. */
export const OVERVIEW_GRIDS = [0.05, 0.12, 0.25, 0.5];

/**
 * 넓게 볼 때 지도에 뜰 수 있는 단지(칸마다 매매·전세·월세 최고가)만 전국에서 뽑는다.
 * 이 파일 하나로 전국 어디를 축소해서 봐도 가격이 바로 나온다. 매일 가격 집계 때 만든다.
 */
export function buildMapOverview(apartments: Apartment[], priceOf: (id: string) => MarkerPrices | null | undefined): MapOverview {
  const top = new Map<string, { apt: Apartment; amount: number }>();
  const cells = new Map<string, number>();
  for (const apt of apartments) {
    const lat = Number(apt.lat), lng = Number(apt.lng);
    if (!lat || !lng) continue;
    const cell = `${Math.floor(lat / COUNT_GRID)},${Math.floor(lng / COUNT_GRID)}`;
    cells.set(cell, (cells.get(cell) || 0) + 1);
    const price = priceOf(apt.id);
    if (!price || !isMappableName(apt.name)) continue;
    for (const kind of ["sale", "jeonse", "wolse"] as const) {
      const amount = price[kind]?.amount || 0;
      if (amount <= 0) continue;
      for (const grid of OVERVIEW_GRIDS) {
        const key = `${kind}|${grid}|${Math.floor(lat / grid)},${Math.floor(lng / grid)}`;
        if (amount > (top.get(key)?.amount || 0)) top.set(key, { apt, amount });
      }
    }
  }
  const apts = [...new Map([...top.values()].map(({ apt }) => [apt.id, apt])).values()];
  return {
    apts: packApartments(apts),
    prices: apts.map((a) => packPrice(a.id, priceOf(a.id) || null)),
    cells: [...cells].map(([k, n]) => [...k.split(",").map(Number), n]),
  };
}
