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
  windows: {
    label: string; from: string; to: string; trades: number; avg_pyeong_price: number | null; jeonse: number; wolse: number;
    /** 전세 보증금 평당 평균(만원), 월세 평균 보증금·월세(만원) */
    avg_jeonse_pyeong: number | null; avg_wolse_deposit: number | null; avg_wolse_rent: number | null;
  }[];
  change: { trades_pct: number | null; pyeong_price_pct: number | null; jeonse_pct: number | null; wolse_pct: number | null };
  /** 최근 90일 전세 평당가 ÷ 매매 평당가 (%) */
  jeonse_ratio: number | null;
  /** 최근 60일 일자별 계약 건수 */
  daily: { date: string; sale: number; jeonse: number; wolse: number }[];
  /** 최근 26주(7일 단위, 오래된 순) 거래 건수와 평균 평당가 */
  weekly: { from: string; sale: number; jeonse: number; wolse: number; sale_pyeong: number | null; jeonse_pyeong: number | null }[];
  top_deals: { name: string; dong: string; area_sqm: number; floor: number | null; price: number; date: string; record: boolean }[];
  top_jeonse: { name: string; area_sqm: number; floor: number | null; deposit: number; date: string }[];
  top_wolse: { name: string; area_sqm: number; floor: number | null; deposit: number; rent: number; date: string }[];
  records: { name: string; area_sqm: number; price: number; prev_max: number; date: string }[];
  active: { name: string; trades: number; jeonse: number; wolse: number }[];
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

const allApartments = () => {
  const aliases = apartmentIdAliases as Record<string, string>;
  return [...(masterApartments as Apartment[]), ...(apartmentOverrides as Apartment[])].filter((apt) => !aliases[String(apt.id)]);
};
const SIDO_PREFIX: Record<string, string> = { 서울특별시: "서울", 경기도: "경기", 인천광역시: "인천", 부산광역시: "부산", 대구광역시: "대구", 대전광역시: "대전", 광주광역시: "광주", 울산광역시: "울산", 세종특별자치시: "세종", 강원도: "강원", 강원특별자치도: "강원", 충청북도: "충북", 충청남도: "충남", 전라북도: "전북", 전북특별자치도: "전북", 전라남도: "전남", 경상북도: "경북", 경상남도: "경남", 제주특별자치도: "제주" };

/**
 * "서울 서초구 반포동" → 시군구 코드 + 동.
 * 시·군·구 없이 "경기도 다산동"처럼 적으면, 그 시·도 안에서 그 동이 있는 시·군·구를 단지 목록으로 찾는다
 * (예전에는 시·도의 첫 시인 수원시로 잘못 잡혔다).
 */
export function parsePartnerRegion(region: string) {
  const words = region.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return null;
  const dongWord = words.find((w, i) => i > 0 && /(동|읍|면|가|리)$/.test(w) && !/(구|군|시)$/.test(w));
  const dong = dongWord ? normalizeDong(dongWord) : null;
  const hasSigungu = words.some((w, i) => i > 0 && w !== dongWord && /(시|군|구)$/.test(w));
  if (!hasSigungu && dong) {
    const sido = SIDO_PREFIX[words[0]] || words[0];
    const counts = new Map<string, number>();
    for (const apt of allApartments()) {
      if (!String(apt.region || "").startsWith(sido) || normalizeDong(apt.umd_nm || apt.district) !== dong) continue;
      const code = resolveLawdCode(apt);
      if (code) counts.set(code, (counts.get(code) || 0) + 1);
    }
    const best = [...counts].sort((a, b) => b[1] - a[1])[0];
    if (!best) return null;
    const sample = allApartments().find((apt) => resolveLawdCode(apt) === best[0]);
    const found = sample ? findLawdCode(String(sample.region || ""), "") : null;
    return { lawdCode: best[0], regionName: found?.region || String(sample?.region || sido), dong };
  }
  const found = findLawdCode(words.slice(0, 3).filter((w) => w !== dongWord).join(" "), "");
  return found ? { lawdCode: found.code, regionName: found.region, dong } : null;
}

/** 시·군·구 안의 읍·면·동 목록 (아파트 단지가 있는 곳만, 단지 많은 순이 아니라 가나다순) */
export function listReportDongs(region: string) {
  const parsed = parsePartnerRegion(region);
  if (!parsed) return null;
  const counts = new Map<string, { name: string; complexes: number }>();
  for (const apt of allApartments()) {
    if (resolveLawdCode(apt) !== parsed.lawdCode) continue;
    const key = normalizeDong(apt.umd_nm || apt.district);
    if (!key) continue;
    const entry = counts.get(key) || { name: dongLabel(apt), complexes: 0 };
    entry.complexes++; counts.set(key, entry);
  }
  return { region: parsed.regionName, dongs: [...counts].sort((a, b) => a[1].name.localeCompare(b[1].name, "ko")).map(([key, v]) => ({ key, ...v })) };
}

/** 단지 주소의 마지막 행정구역 이름 그대로 (다산동, 덕소리, 별내면) */
function dongLabel(apt: Apartment) {
  const leaf = String(apt.umd_nm || apt.district || "").trim().split(/\s+/).pop() || "";
  return /(동|읍|면|리|가)$/.test(leaf) ? leaf : `${leaf}동`;
}

export async function buildWeeklyReport(region: string, budgetMs = 45_000, persist = true): Promise<WeeklyReport | null> {
  const parsed = parsePartnerRegion(region);
  if (!parsed) return null;
  const week = isoWeek();
  const cacheKey = `customer-data/partners/v1/weekly-reports-v2/${parsed.lawdCode}${parsed.dong ? "-" + encodeURIComponent(parsed.dong) : ""}/${week}.json.gz`;
  const cached = persist ? await getR2JsonObject<WeeklyReport | null>(cacheKey, null).catch(() => null) : null;
  if (cached && !cached.partial) return cached;

  const apartments = allApartments()
    .filter((apt) => resolveLawdCode(apt) === parsed.lawdCode)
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
  const avg = (values: number[]) => (values.length ? Math.round(values.reduce((s, v) => s + v, 0) / values.length) : null);
  const isSale = (row: TransactionRow) => row.trade_type === "매매" && Number(row.price) > 0 && Number(row.area_sqm) > 0;
  const isJeonse = (row: TransactionRow) => row.trade_type === "전세" && Number(row.price) > 0 && Number(row.area_sqm) > 0;
  const isWolse = (row: TransactionRow) => row.trade_type === "월세" && Number(row.monthly_rent || 0) > 0;
  const summarize = (rows: TransactionRow[]) => {
    const sales = rows.filter(isSale), jeonse = rows.filter(isJeonse), wolse = rows.filter(isWolse);
    return {
      trades: sales.length, avg_pyeong_price: avg(sales.map(pyeongPrice)),
      jeonse: rows.filter((r) => r.trade_type === "전세").length, wolse: rows.filter((r) => r.trade_type === "월세").length,
      avg_jeonse_pyeong: avg(jeonse.map(pyeongPrice)), avg_wolse_deposit: avg(wolse.map((r) => Number(r.price) || 0)), avg_wolse_rent: avg(wolse.map((r) => Number(r.monthly_rent) || 0)),
    };
  };
  const stats = windows.map((w) => ({ ...w, ...summarize(all.filter(({ row }) => inWindow(row, w)).map(({ row }) => row)) }));
  const pct = (a: number | null, b: number | null) => (a && b ? Math.round(((a - b) / b) * 1000) / 10 : null);

  // 일자별(최근 60일)·주별(최근 26주) 추이
  const daily: WeeklyReport["daily"] = Array.from({ length: 60 }, (_, i) => ({ date: iso(now - (59 - i) * DAY), sale: 0, jeonse: 0, wolse: 0 }));
  const dayIndex = new Map(daily.map((d, i) => [d.date, i]));
  const weekStart = (k: number) => iso(now - (26 - k) * 7 * DAY + DAY);
  const weeklyRows: TransactionRow[][] = Array.from({ length: 26 }, () => []);
  for (const { row } of all) {
    const di = dayIndex.get(row.deal_date);
    if (di !== undefined) { const d = daily[di]; if (row.trade_type === "매매") d.sale++; else if (row.trade_type === "전세") d.jeonse++; else if (row.trade_type === "월세") d.wolse++; }
    const age = Math.floor((now - Date.parse(row.deal_date + "T00:00:00Z")) / DAY);
    if (age >= 0 && age < 26 * 7) weeklyRows[25 - Math.floor(age / 7)].push(row);
  }
  const weekly: WeeklyReport["weekly"] = weeklyRows.map((rows, k) => {
    const sum = summarize(rows);
    return { from: weekStart(k), sale: sum.trades, jeonse: sum.jeonse, wolse: sum.wolse, sale_pyeong: sum.avg_pyeong_price, jeonse_pyeong: sum.avg_jeonse_pyeong };
  });
  const last90 = summarize(all.filter(({ row }) => row.deal_date >= iso(now - 90 * DAY)).map(({ row }) => row));
  const jeonseRatio = last90.avg_pyeong_price && last90.avg_jeonse_pyeong ? Math.round((last90.avg_jeonse_pyeong / last90.avg_pyeong_price) * 1000) / 10 : null;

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
  const activeMap = new Map<string, { trades: number; jeonse: number; wolse: number }>();
  for (const { apt, row } of all.filter(({ row }) => inWindow(row, windows[0]))) {
    const entry = activeMap.get(apt.name) || { trades: 0, jeonse: 0, wolse: 0 };
    if (row.trade_type === "매매") entry.trades++; else if (row.trade_type === "전세") entry.jeonse++; else if (row.trade_type === "월세") entry.wolse++; else continue;
    activeMap.set(apt.name, entry);
  }
  const recentRows = all.filter(({ row }) => inWindow(row, windows[0]));

  const report: WeeklyReport = {
    region: parsed.dong ? `${parsed.regionName} ${apartments[0] ? dongLabel(apartments[0]) : `${parsed.dong}동`}` : parsed.regionName, lawd_code: parsed.lawdCode, dong: parsed.dong, week,
    generated_at: new Date().toISOString(), complexes: apartments.length, partial,
    windows: stats,
    change: { trades_pct: pct(stats[0].trades, stats[1].trades), pyeong_price_pct: pct(stats[0].avg_pyeong_price, stats[1].avg_pyeong_price), jeonse_pct: pct(stats[0].jeonse, stats[1].jeonse), wolse_pct: pct(stats[0].wolse, stats[1].wolse) },
    jeonse_ratio: jeonseRatio, daily, weekly,
    top_jeonse: recentRows.filter(({ row }) => isJeonse(row)).sort((a, b) => Number(b.row.price) - Number(a.row.price)).slice(0, 6).map(({ apt, row }) => ({
      name: apt.name, area_sqm: Number(row.area_sqm), floor: Number.isFinite(Number(row.floor)) ? Number(row.floor) : null, deposit: Number(row.price), date: row.deal_date })),
    top_wolse: recentRows.filter(({ row }) => isWolse(row)).sort((a, b) => Number(b.row.monthly_rent) - Number(a.row.monthly_rent)).slice(0, 6).map(({ apt, row }) => ({
      name: apt.name, area_sqm: Number(row.area_sqm), floor: Number.isFinite(Number(row.floor)) ? Number(row.floor) : null, deposit: Number(row.price) || 0, rent: Number(row.monthly_rent) || 0, date: row.deal_date })),
    top_deals: [...recent].sort((a, b) => Number(b.row.price) - Number(a.row.price)).slice(0, 8).map(({ apt, row }) => ({
      name: apt.name, dong: String(apt.umd_nm || ""), area_sqm: Number(row.area_sqm), floor: Number.isFinite(Number(row.floor)) ? Number(row.floor) : null,
      price: Number(row.price), date: row.deal_date, record: recordIds.has(String(row.id)) })),
    records: records.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10),
    active: [...activeMap].sort((a, b) => (b[1].trades + b[1].jeonse + b[1].wolse) - (a[1].trades + a[1].jeonse + a[1].wolse)).slice(0, 8).map(([name, v]) => ({ name, ...v })),
    notes: [
      "국토교통부 실거래 신고 기준이며, 신고 기한(계약 후 30일) 때문에 최근 30일 수치는 이후 늘어날 수 있습니다.",
      "평당가는 전용면적 기준(3.3058㎡)입니다. 신고가는 같은 단지·비슷한 면적(±2㎡)의 과거 5년 최고가를 넘은 거래입니다.",
      "전세가율은 최근 90일 전세 보증금 평당가를 매매 평당가로 나눈 값입니다. 전월세는 신고 의무 대상 계약만 집계됩니다.",
      ...(partial ? ["대상 단지가 많아 일부 단지만 집계했습니다. 잠시 후 다시 열면 이어서 계산합니다."] : []),
    ],
  };
  if (persist) await putR2JsonObject(cacheKey, report).catch(() => undefined);
  return report;
}
