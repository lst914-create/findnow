/* eslint-disable @typescript-eslint/no-explicit-any */
// 거래 한 건이 이 단지의 거래인지 대조하는 규칙. 큰 단지 목록을 읽지 않는다.
import { normalizeAptName } from "@/lib/normalizeAptName";
import { matchesApartmentTransactionName, matchesApartmentTransactionParcel } from "@/lib/apartmentTransactionAliases";
import { equivalentTransactionDong } from "./transactionDong";
import { isDemolishedBuilding } from "./sharedLots";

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

export function matchesApartmentIdentity(row: TransactionRow, apartment: Record<string, any>, lawdCode: string): boolean {
  if (isDemolishedBuilding(apartment.id, row.build_year)) return false;
  if (row.verifiedSaleTarget && row.verifiedSaleTarget === apartment.id) return true;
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
