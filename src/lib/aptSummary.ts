import "server-only";
import { cache } from "react";
import { unstable_cache } from "next/cache";
import { getApartmentIdsForCanonicalId } from "@/lib/apartments";
import type { AptSummary, SummaryDeal } from "@/lib/aptSummaryTypes";
import { resolveLawdCode } from "@/lib/markerPriceLogic";
import { getTransactionCoverageFromR2, type TransactionCoverage } from "@/lib/r2TransactionArchive";
import { getApartmentTransactionsFromDatabase } from "@/lib/transactionDatabase";
import { findTransactionTarget } from "@/lib/transactionTarget";

const DAY = 86400;

/** 저장소를 잠시 못 읽었을 때 빈 화면이 하루 동안 굳지 않도록, 이 페이지의 재생성 주기를 10분으로 줄인다. */
export const retrySoon = unstable_cache(async () => true, ["retry-soon"], { revalidate: 600 });

function recent(rows: Record<string, unknown>[], amountKey: "dealAmount" | "depositAmount"): SummaryDeal[] {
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
    .slice(0, 3);
}

const loadSummary = unstable_cache(async (id: string): Promise<AptSummary> => {
  const target = findTransactionTarget(id);
  const lawdCode = target ? resolveLawdCode(target) : "";
  const [data, coverage] = await Promise.all([
    getApartmentTransactionsFromDatabase(id, 60, target, getApartmentIdsForCanonicalId(id)),
    lawdCode ? getTransactionCoverageFromR2(lawdCode) : Promise.resolve<TransactionCoverage>({}),
  ]);
  if (!data.ok) throw new Error(`실거래 저장소를 읽지 못했습니다: ${id}`);
  const received = Object.values(coverage).flatMap((month) => Object.values(month).map((entry) => entry.completed_at)).filter(Boolean).sort().at(-1);
  return {
    sales: recent(data.trades, "dealAmount"),
    jeonse: recent(data.rents.filter((r) => !Number(r.monthlyRent)), "depositAmount"),
    hasDeals: data.trades.length + data.rents.length + data.rights.length > 0,
    asOf: received ? new Date(new Date(received).getTime() + 9 * 3600_000).toISOString().slice(0, 10) : null,
  };
}, ["apt-summary-v1"], { revalidate: DAY });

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
