// 공인중개사 회원용 '지역 실거래 주간 동향 리포트'.
// 파트너 활동 지역(시군구, 동까지 적었으면 동)의 아파트 실거래를 R2 원장에서 모아 매주 한 번 계산하고 캐시한다.
import masterApartments from "@/lib/apartments-master.json";
import apartmentOverrides from "@/lib/apartment-overrides.json";
import apartmentIdAliases from "@/lib/apartment-id-aliases.json";
import { getApartmentIdsForCanonicalId } from "@/lib/apartments";
import { matchesApartmentIdentity, normalizeDong, resolveLawdCode, type TransactionRow } from "@/lib/markerPriceLogic";
import { findLawdCode } from "@/lib/publicDataApi";
import { readApartmentRows } from "@/lib/verifiedSales";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- 단지 원본 JSON은 필드가 들쭉날쭉해 markerPriceLogic과 같은 느슨한 형태로 다룬다
type Apartment = Record<string, any>;
import { getR2JsonObject, putR2JsonObject } from "@/lib/r2TransactionArchive";

export type WeeklyReport = {
  region: string; lawd_code: string; dong: string | null; week: string; generated_at: string; complexes: number; partial: boolean;
  windows: { label: string; from: string; to: string; trades: number; avg_pyeong_price: number | null; jeonse: number; wolse: number }[];
  change: { trades_pct: number | null; pyeong_price_pct: number | null };
  top_deals: { name: string; dong: string; area_sqm: number; floor: number | null; price: number; date: string; record: boolean }[];
  records: { name: string; area_sqm: number; price: number; prev_max: number; date: string }[];
  active: { name: string; trades: number }[];
  notes: string[];
};

const DAY = 86400000;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
function isoWeek(date = new Date()) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const start = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return `${d.getUTCFullYear()}-W${String(Math.ceil(((d.getTime() - start.getTime()) / DAY + 1) / 7)).padStart(2, "0")}`;
}
const pyeongPrice = (row: TransactionRow) => Number(row.price) / (Number(row.area_sqm) / 3.3058);

/** "서울 서초구 반포동" → 시군구 코드 + 동 */
export function parsePartnerRegion(region: string) {
  const words = region.trim().split(/\s+/);
  const dongWord = words.find((w, i) => i > 0 && /(동|읍|면|가)$/.test(w) && !/(구|군|시)$/.test(w));
  const found = findLawdCode(words.slice(0, 3).filter((w) => w !== dongWord).join(" "), "");
  return found ? { lawdCode: found.code, regionName: found.region, dong: dongWord ? normalizeDong(dongWord) : null } : null;
}

export async function buildWeeklyReport(region: string, budgetMs = 45_000, persist = true): Promise<WeeklyReport | null> {
  const parsed = parsePartnerRegion(region);
  if (!parsed) return null;
  const week = isoWeek();
  const cacheKey = `customer-data/partners/v1/weekly-reports/${parsed.lawdCode}${parsed.dong ? "-" + encodeURIComponent(parsed.dong) : ""}/${week}.json.gz`;
  const cached = persist ? await getR2JsonObject<WeeklyReport | null>(cacheKey, null).catch(() => null) : null;
  if (cached && !cached.partial) return cached;

  const aliases = apartmentIdAliases as Record<string, string>;
  const apartments = [...(masterApartments as Apartment[]), ...(apartmentOverrides as Apartment[])]
    .filter((apt) => !aliases[String(apt.id)] && resolveLawdCode(apt) === parsed.lawdCode)
    .filter((apt) => !parsed.dong || normalizeDong(apt.umd_nm || apt.district) === parsed.dong);
  const now = Date.now();
  const year = new Date().getFullYear();
  const started = Date.now();
  const rowsByApt: { apt: Apartment; rows: TransactionRow[] }[] = [];
  let cursor = 0, partial = false;
  await Promise.all(Array.from({ length: 12 }, async () => {
    while (cursor < apartments.length) {
      if (Date.now() - started > budgetMs) { partial = true; return; }
      const apt = apartments[cursor++];
      const rows = await readApartmentRows(String(apt.id), getApartmentIdsForCanonicalId(String(apt.id)), [year - 5, year - 4, year - 3, year - 2, year - 1, year]).catch(() => []);
      const exact = rows.filter((row) => !row.is_canceled && !String(row.cancel_date || "").trim() && matchesApartmentIdentity(row, apt, parsed.lawdCode));
      if (exact.length) rowsByApt.push({ apt, rows: exact });
    }
  }));

  // 실거래 신고는 계약 후 30일 안에 들어오므로, 최근 30일은 계속 늘어난다는 점을 리포트에 밝힌다.
  const windows = [
    { label: "최근 30일", from: iso(now - 30 * DAY), to: iso(now) },
    { label: "직전 30일", from: iso(now - 60 * DAY), to: iso(now - 30 * DAY) },
    { label: "최근 7일", from: iso(now - 7 * DAY), to: iso(now) },
  ];
  const inWindow = (row: TransactionRow, w: { from: string; to: string }) => row.deal_date >= w.from && row.deal_date < w.to || (w.to === iso(now) && row.deal_date === w.to);
  const all = rowsByApt.flatMap(({ apt, rows }) => rows.map((row) => ({ apt, row })));
  const stats = windows.map((w) => {
    const rows = all.filter(({ row }) => inWindow(row, w));
    const sales = rows.filter(({ row }) => row.trade_type === "매매" && Number(row.price) > 0 && Number(row.area_sqm) > 0);
    return { ...w, trades: sales.length, avg_pyeong_price: sales.length ? Math.round(sales.reduce((s, { row }) => s + pyeongPrice(row), 0) / sales.length) : null,
      jeonse: rows.filter(({ row }) => row.trade_type === "전세").length, wolse: rows.filter(({ row }) => row.trade_type === "월세").length };
  });
  const pct = (a: number | null, b: number | null) => (a && b ? Math.round(((a - b) / b) * 1000) / 10 : null);

  const recent = all.filter(({ row }) => row.trade_type === "매매" && Number(row.price) > 0 && inWindow(row, windows[0]));
  const records: WeeklyReport["records"] = [];
  const recordIds = new Set<string>();
  for (const { apt, row } of recent) {
    const band = Math.round(Number(row.area_sqm));
    const prior = rowsByApt.find((x) => x.apt === apt)!.rows.filter((r) => r.trade_type === "매매" && r.deal_date < row.deal_date && Math.abs(Number(r.area_sqm) - band) <= 2);
    const prevMax = prior.reduce((m, r) => Math.max(m, Number(r.price)), 0);
    if (prior.length >= 3 && Number(row.price) > prevMax) {
      records.push({ name: apt.name, area_sqm: Number(row.area_sqm), price: Number(row.price), prev_max: prevMax, date: row.deal_date });
      recordIds.add(String(row.id));
    }
  }
  const activeMap = new Map<string, number>();
  for (const { apt } of recent) activeMap.set(apt.name, (activeMap.get(apt.name) || 0) + 1);

  const report: WeeklyReport = {
    region: parsed.dong ? `${parsed.regionName} ${parsed.dong}동` : parsed.regionName, lawd_code: parsed.lawdCode, dong: parsed.dong, week,
    generated_at: new Date().toISOString(), complexes: apartments.length, partial,
    windows: stats, change: { trades_pct: pct(stats[0].trades, stats[1].trades), pyeong_price_pct: pct(stats[0].avg_pyeong_price, stats[1].avg_pyeong_price) },
    top_deals: [...recent].sort((a, b) => Number(b.row.price) - Number(a.row.price)).slice(0, 8).map(({ apt, row }) => ({
      name: apt.name, dong: String(apt.umd_nm || ""), area_sqm: Number(row.area_sqm), floor: Number.isFinite(Number(row.floor)) ? Number(row.floor) : null,
      price: Number(row.price), date: row.deal_date, record: recordIds.has(String(row.id)) })),
    records: records.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10),
    active: [...activeMap].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([name, trades]) => ({ name, trades })),
    notes: [
      "국토교통부 실거래 신고 기준이며, 신고 기한(계약 후 30일) 때문에 최근 30일 수치는 이후 늘어날 수 있습니다.",
      "평당가는 전용면적 기준(3.3058㎡)입니다. 신고가는 같은 단지·비슷한 면적(±2㎡)의 과거 5년 최고가를 넘은 거래입니다.",
      ...(partial ? ["대상 단지가 많아 일부 단지만 집계했습니다. 잠시 후 다시 열면 이어서 계산합니다."] : []),
    ],
  };
  if (persist) await putR2JsonObject(cacheKey, report).catch(() => undefined);
  return report;
}
