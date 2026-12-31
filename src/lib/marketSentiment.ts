/**
 * 매수 심리 — 한국부동산원 R-ONE 주간 아파트 매매·전세 수급동향.
 *
 * 수급지수는 0~200 사이 값으로, 100보다 크면 사려는(빌리려는) 사람이 더 많고
 * 100보다 작으면 팔려는(내놓는) 사람이 더 많다는 뜻이다.
 * - 매매수급동향: T248163133074619 (주간, 2012년 7월~)
 * - 전세수급동향: T245423133086632 (주간, 2012년 7월~)
 *
 * 전체 시계열을 R2 한 파일에 모아 두고, 매일 도는 정기 작업이 새 주만 덧붙인다.
 */
import { getR2JsonObject, putR2JsonObject } from "@/lib/r2TransactionArchive";

const RONE_URL = "https://www.reb.or.kr/r-one/openapi/SttsApiTblData.do";
export const SALE_TABLE = "T248163133074619";
export const JEONSE_TABLE = "T245423133086632";
const R2_KEY = "market/sentiment/v1/weekly.json";
const PAGE_SIZE = 1000;

export type SentimentRegion = { id: string; name: string; fullName: string };

export type SentimentDataset = {
  updatedAt: string;
  source: string;
  regions: SentimentRegion[];
  weekIds: string[]; // R-ONE 주차 ID (예: "202651")
  dates: string[]; // 조사 기준일 (YYYY-MM-DD)
  sale: Record<string, (number | null)[]>; // 지역 ID → 주차별 매매수급지수
  jeonse: Record<string, (number | null)[]>; // 지역 ID → 주차별 전세수급지수
};

type RoneRow = {
  WRTTIME_IDTFR_ID: string;
  WRTTIME_DESC?: string;
  CLS_ID: number | string;
  CLS_NM: string;
  CLS_FULLNM?: string;
  DTA_VAL: number | string | null;
};

function roneKey(): string {
  const key = process.env.RONE_API_KEY;
  if (!key) throw new Error("RONE_API_KEY가 설정되지 않았습니다.");
  return key;
}

async function fetchPage(table: string, page: number, startWeek?: string) {
  const url = new URL(RONE_URL);
  url.searchParams.set("KEY", roneKey());
  url.searchParams.set("Type", "json");
  url.searchParams.set("STATBL_ID", table);
  url.searchParams.set("DTACYCLE_CD", "WK");
  if (startWeek) url.searchParams.set("START_WRTTIME", startWeek);
  url.searchParams.set("pIndex", String(page));
  url.searchParams.set("pSize", String(PAGE_SIZE));

  const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`R-ONE HTTP ${res.status}`);
  const json = (await res.json()) as {
    SttsApiTblData?: [{ head: [{ list_total_count: number }] }, { row: RoneRow[] }];
    RESULT?: { CODE: string; MESSAGE: string };
  };
  if (!json.SttsApiTblData) {
    // INFO-200: 해당 데이터 없음
    if (json.RESULT?.CODE === "INFO-200") return { total: 0, rows: [] as RoneRow[] };
    throw new Error(`R-ONE 응답 오류: ${json.RESULT?.MESSAGE ?? "알 수 없음"}`);
  }
  return { total: json.SttsApiTblData[0].head[0].list_total_count, rows: json.SttsApiTblData[1].row ?? [] };
}

export async function fetchTable(table: string, startWeek?: string): Promise<RoneRow[]> {
  const first = await fetchPage(table, 1, startWeek);
  const rows = [...first.rows];
  const pages = Math.ceil(first.total / PAGE_SIZE);
  for (let page = 2; page <= pages; page += 1) {
    rows.push(...(await fetchPage(table, page, startWeek)).rows);
  }
  return rows;
}

function round1(value: number | string | null): number | null {
  const n = typeof value === "string" ? Number(value) : value;
  return n == null || !Number.isFinite(n) ? null : Math.round(n * 10) / 10;
}

/** 기존 데이터에 새 행을 합친다 (같은 주차는 새 값으로 덮어쓴다). */
export function mergeRows(base: SentimentDataset | null, saleRows: RoneRow[], jeonseRows: RoneRow[]): SentimentDataset {
  const weekDates = new Map<string, string>();
  base?.weekIds.forEach((id, i) => weekDates.set(id, base.dates[i]));
  const regions = new Map<string, SentimentRegion>();
  base?.regions.forEach((r) => regions.set(r.id, r));

  for (const row of [...saleRows, ...jeonseRows]) {
    const desc = (row.WRTTIME_DESC ?? "").slice(0, 10);
    if (!weekDates.has(row.WRTTIME_IDTFR_ID) || desc) weekDates.set(row.WRTTIME_IDTFR_ID, desc || weekDates.get(row.WRTTIME_IDTFR_ID) || "");
    const id = String(row.CLS_ID);
    if (!regions.has(id)) regions.set(id, { id, name: row.CLS_NM, fullName: row.CLS_FULLNM ?? row.CLS_NM });
  }

  const weekIds = [...weekDates.keys()].sort();
  const indexOf = new Map(weekIds.map((id, i) => [id, i]));

  const build = (old: Record<string, (number | null)[]> | undefined, rows: RoneRow[]) => {
    const out: Record<string, (number | null)[]> = {};
    for (const id of regions.keys()) {
      const series: (number | null)[] = new Array(weekIds.length).fill(null);
      const prev = old?.[id];
      if (prev && base) base.weekIds.forEach((w, i) => (series[indexOf.get(w)!] = prev[i] ?? null));
      out[id] = series;
    }
    for (const row of rows) {
      out[String(row.CLS_ID)][indexOf.get(row.WRTTIME_IDTFR_ID)!] = round1(row.DTA_VAL);
    }
    return out;
  };

  return {
    updatedAt: new Date().toISOString(),
    source: "한국부동산원 R-ONE 주간 아파트 매매·전세 수급동향",
    regions: [...regions.values()].sort((a, b) => Number(a.id) - Number(b.id)),
    weekIds,
    dates: weekIds.map((id) => weekDates.get(id) ?? ""),
    sale: build(base?.sale, saleRows),
    jeonse: build(base?.jeonse, jeonseRows),
  };
}

/** R-ONE에서 새 주차를 받아 R2 파일을 갱신한다. 파일이 없으면 2012년부터 전부 받는다. */
export async function publishMarketSentiment(options: { full?: boolean } = {}) {
  const base = options.full ? null : await getR2JsonObject<SentimentDataset | null>(R2_KEY, null);
  // 최근 4주는 수정될 수 있으니 다시 받는다
  const startWeek = base?.weekIds.length ? base.weekIds[Math.max(0, base.weekIds.length - 4)] : undefined;
  const [saleRows, jeonseRows] = await Promise.all([fetchTable(SALE_TABLE, startWeek), fetchTable(JEONSE_TABLE, startWeek)]);
  if (!base && saleRows.length === 0) throw new Error("R-ONE에서 수급동향 데이터를 받지 못했습니다.");
  const dataset = mergeRows(base, saleRows, jeonseRows);
  // 발표는 주 1회라 대부분의 날은 그대로다
  if (JSON.stringify(dataset) !== JSON.stringify(base)) await putR2JsonObject(R2_KEY, dataset);
  memo = { at: Date.now(), data: dataset };
  return dataset;
}

let memo: { at: number; data: SentimentDataset | null } | null = null;

export async function getMarketSentiment(): Promise<SentimentDataset | null> {
  if (memo && Date.now() - memo.at < 10 * 60 * 1000) return memo.data;
  try {
    const data = await getR2JsonObject<SentimentDataset | null>(R2_KEY, null);
    // 아직 파일이 없으면 기억하지 않는다 (첫 생성 직후 바로 보이도록)
    if (data) memo = { at: Date.now(), data };
    return data;
  } catch (error) {
    console.error("[market-sentiment] R2 read failed:", error);
    return null;
  }
}

/* ── 화면용 도우미 ─────────────────────────────────────── */

/** 화면에 보여 줄 주요 지역 (R-ONE 지역 ID) */
export const FEATURED_REGION_IDS = [
  "50001", // 전국
  "50002", // 수도권
  "50008", // 서울
  "50016", // 경기
  "50024", // 인천
  "50003", // 지방권
  "50025", // 부산
  "50029", // 대구
  "50030", // 광주
  "50031", // 대전
  "50032", // 울산
  "50033", // 세종
];

export function regionLabel(region: SentimentRegion): string {
  return region.fullName.split(">").pop() ?? region.name;
}

export type SentimentSeries = {
  region: SentimentRegion;
  dates: string[];
  sale: (number | null)[];
  jeonse: (number | null)[];
};

export function seriesFor(data: SentimentDataset, regionId: string): SentimentSeries | null {
  const region = data.regions.find((r) => r.id === regionId);
  if (!region) return null;
  return { region, dates: data.dates, sale: data.sale[regionId] ?? [], jeonse: data.jeonse[regionId] ?? [] };
}

export function latestValue(series: (number | null)[]): { value: number | null; prev: number | null } {
  let i = series.length - 1;
  while (i >= 0 && series[i] == null) i -= 1;
  let j = i - 1;
  while (j >= 0 && series[j] == null) j -= 1;
  return { value: i >= 0 ? series[i] : null, prev: j >= 0 ? series[j] : null };
}

export function sentimentLabel(value: number | null, kind: "sale" | "jeonse" = "sale"): string {
  if (value == null) return "자료 없음";
  const want = kind === "sale" ? "사려는" : "전세를 구하려는";
  const give = kind === "sale" ? "팔려는" : "전세를 내놓으려는";
  if (value >= 110) return `${want} 사람이 크게 많아요`;
  if (value > 100) return `${want} 사람이 조금 더 많아요`;
  if (value === 100) return "수요와 공급이 비슷해요";
  if (value >= 90) return `${give} 사람이 조금 더 많아요`;
  return `${give} 사람이 크게 많아요`;
}
