import type { RegionPrices } from "./aptIndex";

export const priceOrderLabel = "가격 높은 순 · 매매가 우선, 매매가가 없으면 전세가 기준";

export function byReportedPrice(prices: RegionPrices | null) {
  type Item = { id: string; name: string };
  const amount = (apt: Item) => prices?.[apt.id]?.sale?.amount ?? prices?.[apt.id]?.jeonse?.amount ?? -1;
  return (a: Item, b: Item) => amount(b) - amount(a) || a.name.localeCompare(b.name, "ko") || a.id.localeCompare(b.id);
}
