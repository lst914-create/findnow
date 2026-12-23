/**
 * 토지거래허가(토허제) 승인 현황 — 서울.
 *
 * 출처: 서울부동산정보광장 '토지거래허가 내역 조회' (land.seoul.go.kr, 한국토지정보시스템 연계).
 * 자치구·처리기간(최대 62일)으로 허가·취소 건을 필지(지번) 단위로 돌려준다.
 * 매일 GitHub Actions(land-permits.yml)가 최근 몇 달을 다시 받아 R2 한 파일에 합쳐 두고,
 * 사이트는 그 파일만 읽는다. 필지 지번을 우리 단지 지번과 맞춰 '아파트(단지)별' 건수도 만든다.
 */
export const LAND_PERMITS_KEY = "land-permits/v1/seoul.json.gz";
export const LAND_PERMITS_SOURCE_URL = "https://land.seoul.go.kr/land/other/contractStatus.do";
const API_URL = "https://land.seoul.go.kr/land/wsklis/getContractList.do";

/** 서울 전역 토허제 시행(2025-10) 이후부터 모은다 */
export const LAND_PERMITS_START_YM = "2025-10";

export const SEOUL_GU: { code: string; name: string }[] = [
  { code: "11110", name: "종로구" }, { code: "11140", name: "중구" }, { code: "11170", name: "용산구" },
  { code: "11200", name: "성동구" }, { code: "11215", name: "광진구" }, { code: "11230", name: "동대문구" },
  { code: "11260", name: "중랑구" }, { code: "11290", name: "성북구" }, { code: "11305", name: "강북구" },
  { code: "11320", name: "도봉구" }, { code: "11350", name: "노원구" }, { code: "11380", name: "은평구" },
  { code: "11410", name: "서대문구" }, { code: "11440", name: "마포구" }, { code: "11470", name: "양천구" },
  { code: "11500", name: "강서구" }, { code: "11530", name: "구로구" }, { code: "11545", name: "금천구" },
  { code: "11560", name: "영등포구" }, { code: "11590", name: "동작구" }, { code: "11620", name: "관악구" },
  { code: "11650", name: "서초구" }, { code: "11680", name: "강남구" }, { code: "11710", name: "송파구" },
  { code: "11740", name: "강동구" },
];

/** 원자료 한 건 (필요한 필드만) */
export type RawPermit = {
  SGG_CD: string;
  ACC_YEAR: string;
  ACC_NO: string;
  OBJ_SEQNO: string;
  ADDRESS: string;
  LAND_GBN: string; // 1 일반, 2 산
  BOBN: string;
  BUBN: string;
  HNDL_YMD: string; // 처리일 YYYYMMDD
  USE_PURP: string; // 주거용, 상업용 …
  JOB_GBN_NM: string; // 허가 / 취소
  MESSAGE?: string;
};

/** 자치구 한 달 집계 */
export type PermitCell = {
  permit: number; // 허가
  cancel: number; // 취소
  /** 불허가 (예전 파일에는 없다) */
  deny?: number;
  /** 신청인 취하 (예전 파일에는 없다) */
  withdraw?: number;
  residential: number; // 허가 중 주거용
  apt: number; // 허가 중 우리 아파트 단지 지번과 맞은 건
  /** 단지 id → 허가 건수 */
  complexes: Record<string, number>;
};

export type PermitComplex = { name: string; gu: string; dong: string };

export type LandPermitSnapshot = {
  version: 1;
  generatedAt: string;
  /** 자치구 이름 → 'YYYY-MM' → 집계 */
  cells: Record<string, Record<string, PermitCell>>;
  /** 단지 id → 이름 (매칭된 단지만) */
  complexes: Record<string, PermitComplex>;
};

export const emptyCell = (): PermitCell => ({ permit: 0, cancel: 0, deny: 0, withdraw: 0, residential: 0, apt: 0, complexes: {} });

/** '0151','0116' → '151-116', '0844','0000' → '844' */
export function permitJibun(r: Pick<RawPermit, "LAND_GBN" | "BOBN" | "BUBN">): string {
  const bon = String(Number(r.BOBN || 0));
  const bu = Number(r.BUBN || 0);
  return `${r.LAND_GBN === "2" ? "산" : ""}${bon}${bu ? `-${bu}` : ""}`;
}

/** 우리 단지 지번 표기('산 10-2', '844', '151-0116')를 같은 꼴로 */
export function normalizeJibun(jibun: string): string {
  const m = String(jibun || "").replace(/\s+/g, "").match(/^(산)?(\d+)(?:-(\d+))?/);
  if (!m) return "";
  const bu = Number(m[3] || 0);
  return `${m[1] || ""}${Number(m[2])}${bu ? `-${bu}` : ""}`;
}

export const complexKey = (gu: string, dong: string, jibun: string) => `${gu}|${dong}|${jibun}`;

function ymd(d: Date) {
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}`;
}

/** 'YYYY-MM' 한 달의 처리 내역 (자치구 하나) */
export async function fetchPermitMonth(sggCd: string, ym: string): Promise<RawPermit[]> {
  const [y, m] = ym.split("-").map(Number);
  const begin = ymd(new Date(Date.UTC(y, m - 1, 1)));
  const end = ymd(new Date(Date.UTC(y, m, 0)));
  const body = new URLSearchParams({ sggCd, beginDate: begin, endDate: end });
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
          "X-Requested-With": "XMLHttpRequest",
          Referer: LAND_PERMITS_SOURCE_URL,
          "User-Agent": "Mozilla/5.0 (compatible; findnow-land-permits/1.0)",
        },
        body,
        signal: AbortSignal.timeout(60_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { result?: RawPermit[] };
      const rows = data.result || [];
      if (rows[0]?.MESSAGE === "EXCEPTION") throw new Error("한국토지정보시스템 점검 중");
      return rows;
    } catch (error) {
      lastError = error;
      await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
    }
  }
  throw new Error(`${sggCd} ${ym}: ${lastError instanceof Error ? lastError.message : lastError}`);
}

/** 원자료 → 한 달 집계. aptIndex: complexKey → 단지 id */
export function aggregatePermits(rows: RawPermit[], gu: string, aptIndex: Map<string, string>): PermitCell {
  const cell = emptyCell();
  const seen = new Set<string>();
  for (const r of rows) {
    const id = `${r.SGG_CD}-${r.ACC_YEAR}-${r.ACC_NO}-${r.OBJ_SEQNO}-${r.JOB_GBN_NM}`;
    if (seen.has(id)) continue;
    seen.add(id);
    if (r.JOB_GBN_NM === "취소") {
      cell.cancel++;
      continue;
    }
    if (r.JOB_GBN_NM === "불허가") {
      cell.deny = (cell.deny || 0) + 1;
      continue;
    }
    if (r.JOB_GBN_NM === "취하") {
      cell.withdraw = (cell.withdraw || 0) + 1;
      continue;
    }
    if (r.JOB_GBN_NM !== "허가") continue;
    cell.permit++;
    if (r.USE_PURP === "주거용") cell.residential++;
    const dong = String(r.ADDRESS || "").trim().split(/\s+/)[1] || "";
    const aptId = aptIndex.get(complexKey(gu, dong, permitJibun(r)));
    if (aptId) {
      cell.apt++;
      cell.complexes[aptId] = (cell.complexes[aptId] || 0) + 1;
    }
  }
  return cell;
}

/** 'YYYY-MM' 목록 (from ~ to, 포함) */
export function monthRange(from: string, to: string): string[] {
  const out: string[] = [];
  let [y, m] = from.split("-").map(Number);
  const [ty, tm] = to.split("-").map(Number);
  while (y < ty || (y === ty && m <= tm)) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }
  return out;
}

export function currentYmKst(now = new Date()): string {
  const k = new Date(now.getTime() + 9 * 3600_000);
  return `${k.getUTCFullYear()}-${String(k.getUTCMonth() + 1).padStart(2, "0")}`;
}

/* ───────── 화면용 요약 ───────── */

export type PermitSummaryComplex = { id: string; name: string; dong: string; total: number; monthly: Record<string, number> };

export type PermitSummaryGu = {
  gu: string;
  total: number; // 허가
  apt: number;
  residential: number;
  cancel: number;
  deny: number;
  withdraw: number;
  monthly: Record<string, { permit: number; apt: number }>;
  peakMonth: string | null;
  complexes: PermitSummaryComplex[];
};

export type LandPermitSummary = {
  generatedAt: string;
  year: string;
  years: string[];
  months: string[]; // 그 해의 'YYYY-MM' (데이터가 있는 달까지)
  /** 아직 끝나지 않은 달(이번 달) — 화면에 '집계 중' 표시 */
  partialMonth: string | null;
  total: number;
  apt: number;
  residential: number;
  deny: number;
  withdraw: number;
  monthly: Record<string, { permit: number; apt: number }>;
  districts: PermitSummaryGu[];
  sourceUrl: string;
};

export function summarizeLandPermits(snap: LandPermitSnapshot, year?: string): LandPermitSummary {
  const allMonths = [...new Set(Object.values(snap.cells).flatMap((c) => Object.keys(c)))].sort();
  const years = [...new Set(allMonths.map((m) => m.slice(0, 4)))].sort().reverse();
  const y = year && years.includes(year) ? year : years[0] || String(new Date().getFullYear());
  const months = allMonths.filter((m) => m.startsWith(y));
  const monthly: LandPermitSummary["monthly"] = Object.fromEntries(months.map((m) => [m, { permit: 0, apt: 0 }]));
  let total = 0, apt = 0, residential = 0, deny = 0, withdraw = 0;
  const districts: PermitSummaryGu[] = SEOUL_GU.map(({ name }) => {
    const cells = snap.cells[name] || {};
    const g: PermitSummaryGu = { gu: name, total: 0, apt: 0, residential: 0, cancel: 0, deny: 0, withdraw: 0, monthly: {}, peakMonth: null, complexes: [] };
    const cx = new Map<string, PermitSummaryComplex>();
    for (const m of months) {
      const c = cells[m] || emptyCell();
      g.monthly[m] = { permit: c.permit, apt: c.apt };
      g.total += c.permit;
      g.apt += c.apt;
      g.residential += c.residential;
      g.cancel += c.cancel;
      g.deny += c.deny || 0;
      g.withdraw += c.withdraw || 0;
      monthly[m].permit += c.permit;
      monthly[m].apt += c.apt;
      for (const [id, n] of Object.entries(c.complexes)) {
        const meta = snap.complexes[id];
        const row = cx.get(id) || { id, name: meta?.name || id, dong: meta?.dong || "", total: 0, monthly: {} };
        row.total += n;
        row.monthly[m] = (row.monthly[m] || 0) + n;
        cx.set(id, row);
      }
    }
    g.peakMonth = months.reduce<string | null>((best, m) => (g.monthly[m].permit > (best ? g.monthly[best].permit : 0) ? m : best), null);
    g.complexes = [...cx.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, "ko"));
    total += g.total;
    apt += g.apt;
    residential += g.residential;
    deny += g.deny;
    withdraw += g.withdraw;
    return g;
  });
  districts.sort((a, b) => b.total - a.total);
  const now = currentYmKst(new Date(snap.generatedAt || Date.now()));
  const partialMonth = months.includes(now) ? now : null;
  return { generatedAt: snap.generatedAt, year: y, years, months, partialMonth, total, apt, residential, deny, withdraw, monthly, districts, sourceUrl: LAND_PERMITS_SOURCE_URL };
}
