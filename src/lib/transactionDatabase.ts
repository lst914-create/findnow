import { createClient } from "@supabase/supabase-js";
import { findLawdCode, LAWD_CODES } from "@/lib/publicDataApi";

const PAGE_SIZE = 1000;

function getAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

export interface ApartmentTransactionsResult {
  ok: boolean;
  coverageComplete: boolean;
  trades: Record<string, unknown>[];
  rents: Record<string, unknown>[];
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
  return {
    bucket: "rents" as const,
    value: {
      ...common,
      depositAmount: Number(row.price || 0),
      monthlyRent: Number(row.monthly_rent || 0),
    },
  };
}

/** Fetches the complete 60-calendar-month history from the normalized table. */
export async function getApartmentTransactionsFromDatabase(
  apartmentId: string,
  months = 60,
  apartment?: { sgg_cd?: string; bjd_code?: string; region?: string; apiRegion?: string; district?: string }
): Promise<ApartmentTransactionsResult> {
  const client = getAdminClient();
  if (!client || !apartmentId) return { ok: false, coverageComplete: false, trades: [], rents: [] };

  const now = new Date();
  const firstMonth = new Date(now.getFullYear(), now.getMonth() - Math.max(1, months) + 1, 1);
  const fromDate = `${firstMonth.getFullYear()}-${String(firstMonth.getMonth() + 1).padStart(2, "0")}-01`;
  const monthKeys = Array.from({ length: Math.max(1, months) }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - index, 1);
    return `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}`;
  });
  const directCode = String(apartment?.sgg_cd || apartment?.bjd_code || "").slice(0, 5);
  const lawdCode = LAWD_CODES.some((entry) => entry.code === directCode)
    ? directCode
    : findLawdCode(apartment?.apiRegion || apartment?.region || "", apartment?.district || "")?.code;

  let coverageComplete = false;
  if (lawdCode) {
    const { data: coverage, error: coverageError } = await client
      .from("transaction_sync_months")
      .select("deal_month,trade_type")
      .eq("lawd_code", lawdCode)
      .in("deal_month", monthKeys);
    if (coverageError) {
      console.error("[transactions] Coverage query failed:", coverageError.message);
      return { ok: false, coverageComplete: false, trades: [], rents: [] };
    }
    const covered = new Set((coverage || []).map((row: any) => `${row.deal_month}:${row.trade_type}`));
    coverageComplete = monthKeys.every((month) => covered.has(`${month}:매매`) && covered.has(`${month}:전월세`));
  }
  const rows: Record<string, any>[] = [];

  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await client
      .from("transactions")
      .select("*")
      .eq("apartment_id", apartmentId)
      .gte("deal_date", fromDate)
      .order("deal_date", { ascending: false })
      .range(offset, offset + PAGE_SIZE - 1);

    if (error) {
      console.error("[transactions] Supabase query failed:", error.message);
      return { ok: false, coverageComplete: false, trades: [], rents: [] };
    }

    rows.push(...(data || []));
    if (!data || data.length < PAGE_SIZE) break;
  }

  const trades: Record<string, unknown>[] = [];
  const rents: Record<string, unknown>[] = [];
  for (const row of rows) {
    const mapped = mapRow(row);
    (mapped.bucket === "trades" ? trades : rents).push(mapped.value);
  }
  return { ok: true, coverageComplete, trades, rents };
}
