// 매일 집계해 둔 정비구역 시세(R2)를 구역 목록에 붙인다. 만드는 곳: scripts/zone-market.ts
import { getR2JsonObject, isR2TransactionArchiveConfigured } from "./r2TransactionArchive";
import type { RedevelopmentZone, ZoneMarket } from "./redevelopment";

export const ZONE_MARKET_KEY = "redevelopment/zone-market/v1.json.gz";
export type ZoneMarketFile = { asOf: string; zones: Record<string, ZoneMarket> };

let cache: { until: number; data: Promise<ZoneMarketFile | null> } | undefined;

export function zoneMarket(): Promise<ZoneMarketFile | null> {
  if (!isR2TransactionArchiveConfigured()) return Promise.resolve(null);
  if (cache && Date.now() < cache.until) return cache.data;
  const data = getR2JsonObject<ZoneMarketFile | null>(ZONE_MARKET_KEY, null).catch(() => { cache = undefined; return null; });
  cache = { until: Date.now() + 600000, data };
  return data;
}

export async function attachMarket(zones: RedevelopmentZone[]): Promise<RedevelopmentZone[]> {
  const file = await zoneMarket();
  return file ? zones.map((z) => (file.zones[z.id] ? { ...z, market: file.zones[z.id] } : z)) : zones;
}
