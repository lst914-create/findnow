import { readApartmentRowsWith } from "@/lib/verifiedSaleRows";
import type { SiteMatcher } from "@/lib/siteArchiveMatch";
import "server-only";
import { ownershipLabel, ownershipKey, ownershipPath, type OwnershipIndex } from "./rightsOwnership";
import { getR2JsonObject } from "./r2TransactionArchive";

import { findLawdCode, LAWD_CODES } from "@/lib/publicDataApi";
import {
  getTransactionCoverageFromR2,
  isR2TransactionArchiveConfigured,
  type TransactionCoverage,
} from "@/lib/r2TransactionArchive";
import { matchesApartmentIdentity } from "@/lib/apartmentIdentity";

export interface ApartmentTransactionsResult {
  ok: boolean;
  coverageAvailable: boolean;
  coverageComplete: boolean;
  trades: Record<string, unknown>[];
  rents: Record<string, unknown>[];
  rights: Record<string, unknown>[];
}

function mapRow(row: Record<string, any>) {
  const [year, month, day] = String(row.deal_date || "").slice(0, 10).split("-").map(Number);
  const dealYear = Number(row.deal_year || year || 0);
  const dealMonth = Number(row.deal_month || month || 0);
  const dealDay = Number(row.deal_day || day || 1);
  const common = {
    id: row.source_record_id || row.id,
    dealYear,
    dealMonth,
    dealDay,
    excluUseAr: Number(row.area_sqm),
    floor: Number(row.floor || 0),
    buildYear: row.build_year ? Number(row.build_year) : 0,
    aptName: row.apt_name_raw || "",
    umdNm: row.umd_name || "",
    jibun: row.jibun_raw || "",
    isCanceled: Boolean(row.is_canceled),
    cdealDay: row.cancel_date ? String(row.cancel_date).replaceAll("-", "") : "",
    contractTerm: row.contract_term || "",
    bjdCode: row.bjd_code || "",
  };

  if (row.trade_type === "매매") {
    return { bucket: "trades" as const, value: { ...common, dealAmount: Number(row.price || 0), isRight: false } };
  }
  if (row.trade_type === "입주권" || row.trade_type === "분양권") {
    return { bucket: "rights" as const, value: { ...common, dealAmount: Number(row.price || 0), isRight: true } };
  }
  return {
    bucket: "rents" as const,
    value: {
      ...common,
      depositAmount: Number(row.price || 0),
      monthlyRent: Number(row.monthly_rent || 0),
    },
  };
}

/** Reads the requested apartment history from compressed R2 objects and its regional coverage manifest. */
export async function getApartmentTransactionsFromDatabase(
  apartmentId: string,
  months: number,
  apartment: {
    id?: string;
    name?: string;
    sgg_cd?: string;
    bjd_code?: string;
    region?: string;
    api_region?: string;
    apiRegion?: string;
    district?: string;
    umd_nm?: string;
    jibun?: string;
    built_year?: number | null;
  } | undefined,
  apartmentIds: string[],
  matchesSite: SiteMatcher
): Promise<ApartmentTransactionsResult> {
  if (!isR2TransactionArchiveConfigured() || !apartmentId) {
    return { ok: false, coverageAvailable: false, coverageComplete: false, trades: [], rents: [], rights: [] };
  }

  const now = new Date();
  const monthCount = Math.max(1, Math.min(60, months));
  const firstMonth = new Date(now.getFullYear(), now.getMonth() - monthCount + 1, 1);
  const fromDate = `${firstMonth.getFullYear()}-${String(firstMonth.getMonth() + 1).padStart(2, "0")}-01`;
  const monthKeys = Array.from({ length: monthCount }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - index, 1);
    return `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}`;
  });
  const years = [...new Set(monthKeys.map((month) => Number(month.slice(0, 4))))];
  const directCode = String(apartment?.sgg_cd || apartment?.bjd_code || "").slice(0, 5);
  const lawdCode = LAWD_CODES.some((entry) => entry.code === directCode)
    ? directCode
    : findLawdCode(apartment?.apiRegion || apartment?.region || "", apartment?.district || "")?.code;

  try {
    const [rows, coverage] = await Promise.all([
      readApartmentRowsWith(matchesSite, apartmentId, apartmentIds, years),
      lawdCode ? getTransactionCoverageFromR2(lawdCode) : Promise.resolve({} as TransactionCoverage),
    ]);
    const identityCheckedRows = apartment && lawdCode
      ? rows.filter((row) => matchesApartmentIdentity(row, apartment, lawdCode))
      : rows;

    const hasValidEntry = (month: string, type: string) => {
      const entry = coverage[month]?.[type];
      return Boolean(entry?.completed_at && entry.total_count === entry.stored_count);
    };
    const transactionTypes = ["매매", "전월세", "입주권"];
    const coverageAvailable = Boolean(lawdCode && monthKeys.some((month) =>
      transactionTypes.some((type) => hasValidEntry(month, type))
    ));
    // 막 시작된 달은 다음 수집 때 들어오므로 완성 여부를 따지지 않는다 (매달 1일에 미완성으로 보이지 않게)
    const coverageComplete = Boolean(lawdCode && monthKeys.slice(monthKeys.length > 1 ? 1 : 0).every((month) =>
      transactionTypes.every((type) => hasValidEntry(month, type))
    ));

    const trades: Record<string, unknown>[] = [];
    const rents: Record<string, unknown>[] = [];
    const rights: Record<string, unknown>[] = [];
    const codes = new Set(identityCheckedRows.filter(r => r.trade_type === "입주권" && !r.ownership_gbn)
      .map(r => String(r.lawd_code)).filter(code => /^\d{5}$/.test(code)));
    const indexes = new Map(await Promise.all([...codes].map(async code => [
      code, await getR2JsonObject<OwnershipIndex | null>(ownershipPath(code), null).catch(() => null)
    ] as const)));
    for (const row of identityCheckedRows) {
      if (String(row.deal_date || "") < fromDate) continue;
      const mapped = mapRow(row);
      if (mapped.bucket === "trades") trades.push(mapped.value);
      else if (mapped.bucket === "rights") {
        const rightType = ownershipLabel(row.ownership_gbn || row.ownershipGbn)
          || (row.trade_type === "분양권" ? "분양권" : null)
          || indexes.get(String(row.lawd_code))?.labels[ownershipKey(row)] || null;
        rights.push({ ...mapped.value, rightType });
      }
      else rents.push(mapped.value);
    }
    return { ok: true, coverageAvailable, coverageComplete, trades, rents, rights };
  } catch (error) {
    console.error("[transactions] R2 archive query failed:", error instanceof Error ? error.message : error);
    return { ok: false, coverageAvailable: false, coverageComplete: false, trades: [], rents: [], rights: [] };
  }
}
