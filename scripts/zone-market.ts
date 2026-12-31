// 정비구역별 최근 12개월 신고 매매를 집계해 R2에 올린다. 재개발 자동 작업에서 하루 한 번 돈다.
//   tsx scripts/zone-market.ts          집계 후 저장
//   tsx scripts/zone-market.ts --dry    집계만 하고 출력 (저장 안 함)
import { extractDongFromAddress, extractJibunFromAddress, getLawdCodeFromAddress, publicRedevelopmentApi } from "../src/lib/publicRedevelopmentApi";
import { getR2JsonObject, putR2JsonObject } from "../src/lib/r2TransactionArchive";
import { REDEVELOPMENT_DATA, type ZoneMarket } from "../src/lib/redevelopment";
import { ZONE_MARKET_KEY, type ZoneMarketFile } from "../src/lib/zoneMarket";
import { selectZoneTrades, summarizeZoneTrades, type TradeSource } from "../src/lib/zoneTrades";

const MONTHS = 12;
const asOf = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);

/** 시군구마다 한 번만 받는다 */
const once = new Map<string, ReturnType<TradeSource["fetchAptTradeData"]>>();
const memo = (name: keyof TradeSource) => (code: string, months: number) => {
  const key = name + code;
  if (!once.has(key)) once.set(key, publicRedevelopmentApi[name](code, months));
  return once.get(key)!;
};
const api: TradeSource = { fetchAptTradeData: memo("fetchAptTradeData"), fetchVillaTradeData: memo("fetchVillaTradeData"), fetchSingleHouseTradeData: memo("fetchSingleHouseTradeData") };

async function main() {
  if (publicRedevelopmentApi.isMockMode) throw new Error("DATA_GO_KR_API_KEY가 없습니다.");
  const zones: Record<string, ZoneMarket> = {}, skipped: string[] = [];
  const queue = [...REDEVELOPMENT_DATA];
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let zone = queue.shift(); zone; zone = queue.shift()) {
      const lawdCode = getLawdCodeFromAddress(zone.address), dong = extractDongFromAddress(zone.address, zone.name);
      const found = lawdCode && dong ? await selectZoneTrades(api, { zoneName: zone.name, zoneType: zone.type, lawdCode, dong, jibun: extractJibunFromAddress(zone.address), address: zone.address, months: MONTHS }) : null;
      const market = found && summarizeZoneTrades(found.mode, dong, found.trades, asOf);
      if (market) zones[zone.id] = market;
      else skipped.push(`${zone.name}(${lawdCode ? `${dong} ${found?.trades.length ?? 0}건` : "시군구 모름"})`);
    }
  }));
  const count = Object.keys(zones).length;
  console.log(`집계 ${count}곳 / 전체 ${REDEVELOPMENT_DATA.length}곳, 거래가 모자란 곳: ${skipped.join(", ") || "없음"}`);
  if (publicRedevelopmentApi.failedMonths) console.log(`받지 못한 달 ${publicRedevelopmentApi.failedMonths}개`);
  if (process.argv.includes("--dry")) return console.log(JSON.stringify(zones));
  // 국토교통부 응답이 크게 빠진 날에는 어제 값을 지키고 실패로 알린다
  const before = Object.keys((await getR2JsonObject<ZoneMarketFile | null>(ZONE_MARKET_KEY, null))?.zones ?? {}).length;
  if (!count || count < before * 0.7 || publicRedevelopmentApi.failedMonths > 5) throw new Error(`집계가 ${before}곳에서 ${count}곳으로 바뀌고 받지 못한 달이 ${publicRedevelopmentApi.failedMonths}개라 저장하지 않았습니다.`);
  await putR2JsonObject(ZONE_MARKET_KEY, { asOf, zones } satisfies ZoneMarketFile);
}
main().catch((error) => { console.error(error); process.exit(1); });
