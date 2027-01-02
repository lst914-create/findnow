import "server-only";
import { cache } from "react";
import { unstable_cache } from "next/cache";
import { APARTMENTS_DATA, getApartmentIdsForCanonicalId } from "@/lib/apartments";
import type { AptSummary, SummaryDeal } from "@/lib/aptSummaryTypes";
import { resolveLawdCode } from "@/lib/markerPriceLogic";
import { getTransactionCoverageFromR2, type TransactionCoverage } from "@/lib/r2TransactionArchive";
import { getApartmentTransactionsFromDatabase } from "@/lib/transactionDatabase";
import { calculateRepresentativePrice, representativeAreaRows } from "@/lib/representativePrice";
import { findTransactionTarget } from "@/lib/transactionTarget";
import { matchesSiteArchive } from "@/lib/transactionSites";
import { dealInsights, dongRank } from "@/lib/aptInsights";
import { findRegion, getRegionPrices, regionCodeOf } from "@/lib/aptIndex";

const DAY = 86400;

/** 저장소를 잠시 못 읽었을 때 빈 화면이 하루 동안 굳지 않도록, 이 페이지의 재생성 주기를 10분으로 줄인다. */
export const retrySoon = unstable_cache(async () => true, ["retry-soon"], { revalidate: 600 });

function saleRange(rows:Record<string,unknown>[]){
 const sales=recent(rows,"dealAmount",Infinity);
 const latest=sales[0];
 if(!latest)return;
 const same=sales.filter(s=>Math.round(s.areaSqm*100)===Math.round(latest.areaSqm*100));
 if(same.length<2)return;
 const amounts=same.map(s=>s.amount);
 return {area:latest.areaSqm,first:same[same.length-1].date,last:latest.date,count:same.length,low:Math.min(...amounts),high:Math.max(...amounts),latest:latest.amount};
}

function recent(rows: Record<string, unknown>[], amountKey: "dealAmount" | "depositAmount",limit=3): SummaryDeal[] {
  const pad = (v: unknown) => String(v).padStart(2, "0");
  return rows
    .filter((r) => !r.isCanceled && !String(r.cdealDay || "").trim() && Number(r[amountKey]) > 0 && Number(r.excluUseAr) > 0)
    .map((r) => ({
      date: `${r.dealYear}-${pad(r.dealMonth)}-${pad(r.dealDay)}`,
      amount: Number(r[amountKey]),
      areaSqm: Number(r.excluUseAr),
      floor: Number(r.floor) || null,
    }))
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, limit);
}

/** 화면이 다 뜬 뒤의 상단 가격과 같은 값. 첫 HTML과 숫자가 달라 가격이 바뀌어 보이지 않게 한다. */
const byId=new Map(APARTMENTS_DATA.map(a=>[a.id,a]));
function headlinePrice(id: string, rows: Record<string, unknown>[]): AptSummary["price"] {
  const apt = byId.get(id);
  const valid = rows.filter((r) => !r.isCanceled && !String(r.cdealDay || "").trim() && Number(r.dealAmount) > 0 && Number(r.excluUseAr) > 0);
  const rep = calculateRepresentativePrice(apt || { id }, representativeAreaRows(valid, Number(apt?.area_sqm || 0), (r) => Number(r.excluUseAr)));
  const latest = rep.latestTx;
  if (!latest || rep.priceNum <= 0) return null;
  const pad = (v: unknown) => String(v).padStart(2, "0");
  return { amount: rep.priceNum, count: rep.recent1MonthCount || 1, areaSqm: Number(latest.excluUseAr), date: `${latest.dealYear}-${pad(latest.dealMonth)}-${pad(latest.dealDay)}` };
}

function lastDealOf(rows: Record<string, unknown>[]): string | null {
  const pad = (v: unknown) => String(v).padStart(2, "0");
  return rows
    .filter((r) => !r.isCanceled && !String(r.cdealDay || "").trim())
    .map((r) => `${r.dealYear}-${pad(r.dealMonth)}-${pad(r.dealDay)}`)
    .sort().at(-1) || null;
}

async function rankInDong(id: string) {
  const apt = byId.get(id);
  const region = apt && findRegion(regionCodeOf({ ...apt }) || "");
  if (!apt?.district || !region) return null;
  try {
    const prices = await getRegionPrices(region.codes);
    return dongRank(id, apt.district, region.apts.filter((a) => a.district === apt.district).map((a) => ({ id: a.id, sale: prices[a.id]?.sale })));
  } catch {
    return null; // 순위 한 줄만 빠진다
  }
}

const loadSummary = unstable_cache(async (id: string): Promise<AptSummary> => {
  const target = findTransactionTarget(id);
  const lawdCode = target ? resolveLawdCode(target) : "";
  const [data, coverage, rank] = await Promise.all([
    getApartmentTransactionsFromDatabase(id, 60, target, getApartmentIdsForCanonicalId(id), matchesSiteArchive),
    lawdCode ? getTransactionCoverageFromR2(lawdCode) : Promise.resolve<TransactionCoverage>({}),
    rankInDong(id),
  ]);
  if (!data.ok) throw new Error(`실거래 저장소를 읽지 못했습니다: ${id}`);
  const received = Object.values(coverage).flatMap((month) => Object.values(month).map((entry) => entry.completed_at)).filter(Boolean).sort().at(-1);
  return {
    price: headlinePrice(id, [...data.trades, ...data.rights]),
    range: saleRange(data.trades),
    sales: recent(data.trades, "dealAmount"),
    jeonse: recent(data.rents.filter((r) => !Number(r.monthlyRent)), "depositAmount"),
    insights: dealInsights({ name: byId.get(id)?.name || "이 단지", trades: data.trades, rents: data.rents, households: Number(byId.get(id)?.household_count) || 0, rank }),
    hasDeals: data.trades.length + data.rents.length + data.rights.length > 0,
    lastDeal: lastDealOf([...data.trades, ...data.rents, ...data.rights]),
    asOf: received ? new Date(new Date(received).getTime() + 9 * 3600_000).toISOString().slice(0, 10) : null,
  };
}, ["apt-summary-v5"], { revalidate: DAY });

/** 단지의 최근 실거래 요약. 저장소를 못 읽으면 null (거래가 없는 것과 구분한다). */
export const getAptSummary = cache(async (id: string): Promise<AptSummary | null> => {
  try {
    return await loadSummary(id);
  } catch (error) {
    console.error("[apt-summary]", error instanceof Error ? error.message : error);
    await retrySoon();
    return null;
  }
});
