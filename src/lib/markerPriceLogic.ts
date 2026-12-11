/* eslint-disable @typescript-eslint/no-explicit-any */
import { findLawdCode } from "@/lib/publicDataApi";
import { averageLatestFiveTransactions, excludeLowPriceOutliers, isRentalOnlyApt, supplyPyeongFromArea } from "@/lib/representativePrice";
import { normalizeAptName } from "@/lib/normalizeAptName";
import { matchesApartmentTransactionName, matchesApartmentTransactionParcel } from "@/lib/apartmentTransactionAliases";
import { getApartmentTransactionsFromR2 } from "@/lib/r2TransactionArchive";

export type TransactionRow = Record<string, any> & {
  deal_date: string;
  deal_type?: string;
  trade_type?: string;
  area_sqm?: number;
  floor?: number | null;
  price?: number;
  monthly_rent?: number;
  is_canceled?: boolean;
};

export type MarkerTrade = {
  amount: number;
  tradeCount?: number;
  monthlyRent: number;
  areaSqm: number;
  pyeong: number;
  dealDate: string;
  floor: number | null;
};

export type MarkerPrices = {
  sale: MarkerTrade | null;
  jeonse: MarkerTrade | null;
  wolse: MarkerTrade | null;
};

import { equivalentTransactionDong } from "./transactionDong";

export function normalizeDong(value: unknown): string {
  const parts = String(value || "").trim().split(/\s+/).filter(Boolean);
  const leaf = parts[parts.length - 1] || "";
  return leaf.replace(/(동|읍|면|리)$/, "");
}

export function normalizeJibun(value: unknown): string {
  let lot = String(value || "").trim().replace(/\s+/g, "");
  if (!lot) return "";
  const mountain = lot.startsWith("산");
  if (mountain) lot = lot.slice(1);
  const [mainPart, subPart = "0"] = lot.split("-");
  const main = Number.parseInt(mainPart, 10);
  const sub = Number.parseInt(subPart, 10) || 0;
  if (!Number.isFinite(main)) return "";
  return `${mountain ? "산" : ""}${main}${sub > 0 ? `-${sub}` : ""}`;
}

export function supplyPyeong(areaSqm: number): number {
  return supplyPyeongFromArea(areaSqm);
}

export function getDateWindow(monthCount = 60) {
  const now = new Date();
  const safeMonthCount = Math.min(60, Math.max(1, monthCount));
  const firstMonth = new Date(now.getFullYear(), now.getMonth() - safeMonthCount + 1, 1);
  const fromDate = `${firstMonth.getFullYear()}-${String(firstMonth.getMonth() + 1).padStart(2, "0")}-01`;
  const months = Array.from({ length: safeMonthCount }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - index, 1);
    return `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}`;
  });
  const years = [...new Set(months.map((month) => Number(month.slice(0, 4))))];
  return { fromDate, months, years };
}

export function resolveLawdCode(apartment: Record<string, any>): string {
  const directCode = String(apartment.sgg_cd || apartment.bjd_code || "").slice(0, 5);
  if (/^\d{5}$/.test(directCode)) return directCode;
  return findLawdCode(apartment.api_region || apartment.region || "", apartment.district || "")?.code || "";
}

export function matchesApartmentIdentity(row: TransactionRow, apartment: Record<string, any>, lawdCode: string): boolean {
  const apartmentDong = normalizeDong(apartment.umd_nm || apartment.district);
  const transactionDong = normalizeDong(row.umd_name);
  const apartmentLot = normalizeJibun(apartment.jibun);
  const transactionLot = normalizeJibun(row.jibun_raw);
  if (!lawdCode || String(row.lawd_code || row.bjd_code || "").slice(0, 5) !== lawdCode) return false;
  if (!apartmentDong || !transactionDong) return false;
  if (apartmentDong !== transactionDong && !(apartmentLot && apartmentLot === transactionLot
    && matchesApartmentTransactionName(row.apt_name_raw, apartment)
    && equivalentTransactionDong(apartment.umd_nm || apartment.district, row.umd_name))) return false;

  const apartmentName = normalizeAptName(String(apartment.name || ""));
  const transactionName = normalizeAptName(String(row.apt_name_raw || ""));
  const nameCompatible = matchesApartmentTransactionName(row.apt_name_raw, apartment) || Boolean(
    apartmentName.length >= 2
    && transactionName.length >= 2
    && (apartmentName === transactionName
      || apartmentName.includes(transactionName)
      || transactionName.includes(apartmentName))
  );
  const exactParcel = Boolean(apartmentLot && transactionLot && apartmentLot === transactionLot);
  const approvedParcelCluster = matchesApartmentTransactionParcel(row.jibun_raw, apartment)
    && matchesApartmentTransactionName(row.apt_name_raw, apartment);
  const exactApprovedAlias = matchesApartmentTransactionName(row.apt_name_raw, apartment)
    && (String(apartment.id || "") !== "kakao-11322897" || approvedParcelCluster);
  if (!exactParcel && !exactApprovedAlias) return false;
  const apartmentYear = Number(apartment.built_year || 0);
  const transactionYear = Number(row.build_year || 0);
  if (!exactParcel && !approvedParcelCluster && apartmentYear && transactionYear && Math.abs(apartmentYear - transactionYear) > 4) return false;
  if (!exactParcel && !approvedParcelCluster && apartmentYear && transactionYear
    && Math.abs(apartmentYear - transactionYear) > 4 && !nameCompatible) return false;
  return true;
}

export function selectLatestTrade(
  rows: TransactionRow[],
  tradeType: "매매" | "전세" | "월세",
  targetAreaSqm: number,
  fromDate: string,
): MarkerTrade | null {
  let candidates = rows.filter((row) => {
    if (String(row.deal_date || "") < fromDate || row.is_canceled) return false;
    if (String(row.trade_type || "") !== tradeType || !(Number(row.area_sqm || 0) > 0)) return false;
    if (tradeType === "매매") return Number(row.price || 0) > 0;
    return Number(row.price || 0) > 0 || Number(row.monthly_rent || 0) > 0;
  });

  if (targetAreaSqm > 0 && candidates.length) {
    const areaTolerance = Math.max(2.5, targetAreaSqm * 0.06);
    const sameArea = candidates.filter((row) => Math.abs(Number(row.area_sqm) - targetAreaSqm) <= areaTolerance);
    if (sameArea.length) candidates = sameArea;
    else {
      const closestArea = Math.min(...candidates.map((row) => Math.abs(Number(row.area_sqm) - targetAreaSqm)));
      if (closestArea <= Math.max(5, targetAreaSqm * 0.1)) {
        candidates = candidates.filter((row) => Math.abs(Number(row.area_sqm) - targetAreaSqm) === closestArea);
      } else {
        const counts = new Map<number, number>();
        for (const row of candidates) {
          const pyeong = supplyPyeong(Number(row.area_sqm));
          counts.set(pyeong, (counts.get(pyeong) || 0) + 1);
        }
        const commonPyeong = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0];
        if (commonPyeong) candidates = candidates.filter((row) => supplyPyeong(Number(row.area_sqm)) === commonPyeong);
      }
    }
  } else if (candidates.length) {
    const counts = new Map<number, number>();
    for (const row of candidates) {
      const pyeong = supplyPyeong(Number(row.area_sqm));
      counts.set(pyeong, (counts.get(pyeong) || 0) + 1);
    }
    const commonPyeong = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0];
    if (commonPyeong) candidates = candidates.filter((row) => supplyPyeong(Number(row.area_sqm)) === commonPyeong);
  }

  const nonFirstFloor = candidates.filter((row) => Number(row.floor || 0) > 1);
  if (nonFirstFloor.length) candidates = nonFirstFloor;
  candidates = excludeLowPriceOutliers(candidates, (row) => Number(row.price || 0));
  candidates.sort((a, b) => String(b.deal_date).localeCompare(String(a.deal_date)));
  const latest = candidates[0];
  if (!latest) return null;
  const areaSqm = Number(latest.area_sqm);
  const average = tradeType === "매매"
    ? averageLatestFiveTransactions(candidates, (row) => Number(row.price || 0), (row) => String(row.deal_date || ""))
    : { amount: Number(latest.price || 0), count: 1 };
  return {
    amount: average.amount,
    tradeCount: average.count,
    monthlyRent: Number(latest.monthly_rent || 0),
    areaSqm,
    pyeong: supplyPyeong(areaSqm),
    dealDate: String(latest.deal_date),
    floor: Number.isFinite(Number(latest.floor)) ? Number(latest.floor) : null,
  };
}

export async function buildR2MarkerPriceForApartment(
  apartment: Record<string, any>,
  years: number[],
  targetAreaOverride = 0,
  archiveIds: string[] = [String(apartment.id)],
): Promise<MarkerPrices> {
  const lawdCode = resolveLawdCode(apartment);
  if (!lawdCode || !normalizeDong(apartment.umd_nm || apartment.district) || !normalizeJibun(apartment.jibun)) {
    return { sale: null, jeonse: null, wolse: null };
  }
  const { fromDate } = getDateWindow(60);
  const rowGroups = await Promise.all([...new Set([String(apartment.id), ...archiveIds])]
    .map((id) => getApartmentTransactionsFromR2(id, years)));
  const rows = [...new Map(rowGroups.flat().map((row) => [String(row.source_record_id || row.id), row])).values()];
  const exactRows = rows.filter((row) => matchesApartmentIdentity(row, apartment, lawdCode));
  const targetAreaSqm = Number(apartment.area_sqm || targetAreaOverride || 0);
  return {
    sale: isRentalOnlyApt(apartment) ? null : selectLatestTrade(exactRows, "매매", targetAreaSqm, fromDate),
    jeonse: selectLatestTrade(exactRows, "전세", targetAreaSqm, fromDate),
    wolse: selectLatestTrade(exactRows, "월세", targetAreaSqm, fromDate),
  };
}

