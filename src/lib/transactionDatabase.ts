import "server-only";

import { findLawdCode, LAWD_CODES } from "@/lib/publicDataApi";
import {
  getApartmentTransactionsFromR2,
  getTransactionCoverageFromR2,
  isR2TransactionArchiveConfigured,
  type TransactionCoverage,
} from "@/lib/r2TransactionArchive";
import { matchesApartmentIdentity } from "@/lib/markerPriceLogic";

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
  if (row.trade_type === "입주권") {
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
  months = 60,
  apartment?: {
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
  },
  apartmentIds: string[] = [apartmentId]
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
    const [rowGroups, coverage]: [Awaited<ReturnType<typeof getApartmentTransactionsFromR2>>[], TransactionCoverage] = await Promise.all([
      Promise.all([...new Set([apartmentId, ...apartmentIds])].map((id) => getApartmentTransactionsFromR2(id, years))),
      lawdCode ? getTransactionCoverageFromR2(lawdCode) : Promise.resolve({} as TransactionCoverage),
    ]);
    // A source alias may already have an R2 archive; merge it with the canonical
    // archive while keeping one copy of each source transaction.
    const rows = [...new Map(rowGroups.flat().map((row) => [String(row.source_record_id || row.id), row])).values()];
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
    const coverageComplete = Boolean(lawdCode && monthKeys.every((month) =>
      transactionTypes.every((type) => hasValidEntry(month, type))
    ));

    const trades: Record<string, unknown>[] = [];
    const rents: Record<string, unknown>[] = [];
    const rights: Record<string, unknown>[] = [];
    for (const row of identityCheckedRows) {
      if (String(row.deal_date || "") < fromDate) continue;
      const mapped = mapRow(row);
      if (mapped.bucket === "trades") trades.push(mapped.value);
      else if (mapped.bucket === "rights") rights.push(mapped.value);
      else rents.push(mapped.value);
    }
    return { ok: true, coverageAvailable, coverageComplete, trades, rents, rights };
  } catch (error) {
    console.error("[transactions] R2 archive query failed:", error instanceof Error ? error.message : error);
    return { ok: false, coverageAvailable: false, coverageComplete: false, trades: [], rents: [], rights: [] };
  }
}
