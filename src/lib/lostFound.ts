/**
 * 우리 동네 분실물 찾기 — 공공 습득물 데이터를 모아 R2에 한 파일로 둔다.
 *
 * 출처
 *  - 서울시 유실물(버스·택시 회사 분실센터): 서울 열린데이터광장 lostArticleInfo. 접수일이 최근인 1,000건.
 *  - 포털기관 습득물(전국 지하철·버스회사·공항·매장 등): 공공데이터포털 LosPtfundInfoInqireService. 최근 14일, 시·도별.
 *  - 분실신고(잃어버린 사람이 낸 신고): 공공데이터포털 LostGoodsInfoInqireService. 최근 7일, 시·도별.
 *  - 경찰청 습득물(전국 경찰서·지구대): 공공데이터포털 LosfundInfoInqireService. 최근 14일, 시·도별.
 *    서비스키가 이 API에 승인되지 않았으면 건너뛰고 policeAvailable=false 로 남긴다.
 *
 * 공개 데이터의 물품 이름에 습득자·분실자 이름 일부와 전화번호가 섞여 있어 저장 전에 지운다.
 */
import { getR2JsonObject, putR2JsonObject } from "@/lib/r2TransactionArchive";

export const LOST_FOUND_KEY = "public-data/lost-found/v1/latest.json.gz";
/** 이보다 오래되면 다음 요청 뒤에 새로 모은다 */
export const LOST_FOUND_STALE_MS = 6 * 3600_000;

import type { LostFoundItem, LostFoundSnapshot, LostFoundSource } from "@/lib/lostFoundTypes";
export type { LostFoundItem, LostFoundSnapshot, LostFoundSource };

/** 이름 일부(홍길*님), 전화번호, 괄호 속 메모(연락됨·수령함·차량번호)를 지운다 */
export function cleanItemName(raw: string): string {
  return String(raw || "")
    .replace(/\([^)]*\)|\[[^\]]*\]/g, " ")
    .replace(/0\d{1,2}[-.\s]?[\d*]{3,4}[-.\s]?[\d*]{4}/g, " ")
    .replace(/\S*\*+\S*님?/g, " ")
    .replace(/\S+님/g, " ")
    .replace(/(본인)?수령(완료|함)?|연락\s*(됨|완료)|통화\s*완료/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s\-–,.:/]+|[\s\-–,.:/]+$/g, "")
    .slice(0, 40);
}

const KIND_ALIASES: [RegExp, string][] = [
  [/휴대폰|핸드폰|스마트폰|아이폰|갤럭시|전화기/, "휴대폰"],
  [/지갑/, "지갑"],
  [/가방|백팩|베낭|배낭|에코백|핸드백|쇼핑백/, "가방"],
  [/카드|신분증|면허증|여권|증명서/, "카드·신분증"],
  [/현금|돈|상품권/, "현금·상품권"],
  [/옷|의류|잠바|점퍼|코트|모자|목도리|장갑|신발/, "의류·잡화"],
  [/노트북|태블릿|아이패드|이어폰|에어팟|버즈|전자|카메라|시계/, "전자기기"],
  [/서류|책|파일|봉투/, "서류·책"],
  [/열쇠|키/, "열쇠"],
];

export function normalizeKind(...texts: string[]): string {
  const text = texts.join(" ");
  return KIND_ALIASES.find(([re]) => re.test(text))?.[1] ?? "기타";
}

// ── 서울시 유실물 ─────────────────────────────────────────────
type SeoulRow = { LOST_MNG_NO: string; LOST_STTS: string; REG_YMD: string; RCV_YMD: string; CSTD_PLC: string; LOST_NM: string; LOST_KND: string; RCPL: string; INQ_CNT: string };

async function seoulRows(start: number, end: number, key: string) {
  let reason = "";
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await new Promise((resolve) => setTimeout(resolve, 2000 * attempt));
    try {
      const res = await fetch(`http://openapi.seoul.go.kr:8088/${encodeURIComponent(key)}/json/lostArticleInfo/${start}/${end}/`, { cache: "no-store", signal: AbortSignal.timeout(20_000) });
      const text = await res.text();
      if (text.trimStart().startsWith("{")) {
        const json = JSON.parse(text) as { lostArticleInfo?: { list_total_count: number; row: SeoulRow[] }; RESULT?: { CODE?: string; MESSAGE?: string } };
        if (json.lostArticleInfo) return json.lostArticleInfo;
        reason = `${json.RESULT?.CODE || ""} ${json.RESULT?.MESSAGE || ""}`;
      } else reason = `HTTP ${res.status} ${text.slice(0, 160)}`;
    } catch (error) {
      const e = error as Error & { cause?: { code?: string } };
      reason = `${e.message} ${e.cause?.code || ""}`;
    }
  }
  throw new Error(`서울시 유실물 ${start}-${end}: ${reason.replaceAll(key, "***").trim()}`);
}

export async function collectSeoul(): Promise<LostFoundItem[]> {
  const key = process.env.SEOUL_OPENAPI_KEY?.trim();
  if (!key) {
    console.warn("[lost-found] SEOUL_OPENAPI_KEY가 없어 서울 대중교통 습득물을 모으지 못했습니다.");
    throw new Error("SEOUL_OPENAPI_KEY 없음");
  }
  const head = await seoulRows(1, 1, key);
  const total = head?.list_total_count || 0;
  if (!total) throw new Error("서울시 유실물 응답 없음");
  // 번호가 접수일 순서가 아니라서 뒤쪽 5,000건을 받아 접수일이 가장 가까운 1,000건을 고른다
  const starts = [0, 1, 2, 3, 4].map((n) => total - 1000 * (n + 1) + 1).filter((start) => start > 0);
  const day = (r: SeoulRow) => r.RCV_YMD || r.REG_YMD || "";
  const rows = (await Promise.all(starts.map((start) => seoulRows(start, start + 999, key))))
    .flatMap((page) => page.row || [])
    .sort((a, b) => day(b).localeCompare(day(a)))
    .slice(0, 1000);
  return rows.map((r): LostFoundItem => {
    const name = cleanItemName(r.LOST_NM) || r.LOST_KND || "습득물";
    return {
      id: `seoul-${r.LOST_MNG_NO}`,
      source: "seoul",
      name,
      kind: normalizeKind(r.LOST_KND, name),
      date: (r.RCV_YMD || r.REG_YMD || "").slice(0, 10),
      status: r.LOST_STTS === "수령" ? "수령" : r.LOST_STTS === "경찰서이관" ? "이관" : "보관",
      keeper: r.RCPL || "서울 대중교통",
      keeperPlace: r.CSTD_PLC || undefined,
      sido: "서울",
      views: Number(r.INQ_CNT) || undefined,
    };
  });
}

// ── 경찰청 습득물 ─────────────────────────────────────────────
const POLICE_API = "https://apis.data.go.kr/1320000/LosfundInfoInqireService/getLosfundInfoAccToClAreaPd";
// LOST112 습득 지역 코드 (시·도). 승인 후 실제 응답으로 한 번 더 확인할 것.
const POLICE_AREA: Record<string, string> = {
  서울: "LCA000", 강원: "LCH000", 경기: "LCI000", 경남: "LCJ000", 경북: "LCK000", 광주: "LCQ000",
  대구: "LCR000", 대전: "LCS000", 부산: "LCT000", 울산: "LCU000", 인천: "LCV000", 전남: "LCL000",
  전북: "LCM000", 충남: "LCN000", 충북: "LCO000", 제주: "LCP000", 세종: "LCW000",
};
const ymd = (d: Date) => new Date(d.getTime() + 9 * 3600_000).toISOString().slice(0, 10).replaceAll("-", "");
const tag = (xml: string, name: string) => xml.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`))?.[1]?.trim() || "";

async function collectPolice(): Promise<{ available: boolean; items: LostFoundItem[] }> {
  const key = process.env.DATA_GO_KR_API_KEY || process.env.NEXT_PUBLIC_DATA_GO_KR_API_KEY;
  if (!key) return { available: false, items: [] };
  const now = new Date();
  const items: LostFoundItem[] = [];
  for (const [sido, area] of Object.entries(POLICE_AREA)) {
    const params = new URLSearchParams({ START_YMD: ymd(new Date(now.getTime() - 14 * 86400_000)), END_YMD: ymd(now), N_FD_LCT_CD: area, pageNo: "1", numOfRows: "1000" });
    const xml = await fetch(`${POLICE_API}?serviceKey=${/%[0-9A-F]{2}/i.test(key) ? key : encodeURIComponent(key)}&${params}`, { cache: "no-store" }).then((r) => r.text()).catch(() => "");
    if (/SERVICE_KEY_IS_NOT_REGISTERED|SERVICE ACCESS DENIED|returnReasonCode>(12|20|30|31)</.test(xml)) {
      console.warn("[lost-found] 경찰청 습득물 API 활용 승인이 없어 건너뜁니다 (data.go.kr 활용신청 필요).");
      return { available: false, items: [] };
    }
    for (const x of xml.match(/<item>[\s\S]*?<\/item>/g) || []) {
      const name = cleanItemName(tag(x, "fdPrdtNm") || tag(x, "fdSbjt"));
      if (!name) continue;
      const keeper = tag(x, "depPlace");
      const img = tag(x, "fdFilePathImg");
      const district = keeper.match(/^(?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주)?\s*([가-힣]{1,4}?)(?:경찰서|지구대|파출소)/)?.[1];
      items.push({
        id: `police-${tag(x, "atcId")}-${tag(x, "fdSn")}`,
        source: "police",
        name,
        kind: normalizeKind(tag(x, "prdtClNm"), name),
        date: tag(x, "fdYmd").slice(0, 10),
        status: "보관",
        keeper: keeper || `${sido} 경찰서`,
        sido,
        district,
        image: img && !/img02_no_img/.test(img) ? img : undefined,
      });
    }
  }
  return { available: true, items };
}

// ── 경찰청 유실물 포털: 포털기관 습득물·분실신고 ─────────────────
const LOST112 = "https://apis.data.go.kr/1320000";
const LOST112_PAGE = 1000;
// 광주와 전남은 하나의 코드(LCG000)로 합쳐져 나온다. 예전 코드(LCQ000·LCL000)는 0건이다.
const LOST112_AREA: Record<string, string> = Object.fromEntries([
  ...Object.entries(POLICE_AREA).filter(([sido]) => sido !== "광주" && sido !== "전남"),
  ["광주·전남", "LCG000"],
]);

/** 전국 시·도를 돌며 모은다. 끝내 못 받은 시·도는 이전 자료를 그대로 쓰고, 모두 실패하면 오류를 낸다. */
async function collectLost112(path: string, areaParam: string, days: number, read: (xml: string, sido: string) => LostFoundItem | null, previous: LostFoundItem[]): Promise<LostFoundItem[]> {
  const key = (process.env.DATA_GO_KR_API_KEY || process.env.NEXT_PUBLIC_DATA_GO_KR_API_KEY)?.trim();
  if (!key) throw new Error("DATA_GO_KR_API_KEY 없음");
  const serviceKey = /%[0-9A-F]{2}/i.test(key) ? key : encodeURIComponent(key);
  const now = new Date();
  const from = ymd(new Date(now.getTime() - days * 86400_000)), to = ymd(now);
  const load = async (area: string, page: number) => {
    let reason = "";
    for (let attempt = 0; attempt < 5; attempt++) {
      if (attempt) await new Promise((resolve) => setTimeout(resolve, 3000 * attempt));
      try {
        const res = await fetch(`${LOST112}/${path}?serviceKey=${serviceKey}&START_YMD=${from}&END_YMD=${to}&${areaParam}=${area}&pageNo=${page}&numOfRows=${LOST112_PAGE}`, { cache: "no-store", signal: AbortSignal.timeout(40_000) });
        const xml = await res.text();
        if (tag(xml, "resultCode") === "00") return xml;
        reason = tag(xml, "errMsg") || tag(xml, "resultMsg") || `HTTP ${res.status}`;
        if (/NOT_REGISTERED|ACCESS_DENIED/.test(reason)) break;
      } catch (error) {
        reason = error instanceof Error ? error.message : "연결 실패";
      }
    }
    throw new Error(`${path.split("/")[0]} ${area} ${page}쪽: ${reason}`);
  };
  const items = new Map<string, LostFoundItem>();
  const failed: string[] = [];
  const oldest = new Date(now.getTime() - (days + 1) * 86400_000).toISOString().slice(0, 10);
  const queue = Object.entries(LOST112_AREA);
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [sido, area] = next;
      try {
        const found: LostFoundItem[] = [];
        for (let page = 1, pages = 1; page <= pages; page++) {
          const xml = await load(area, page);
          pages = Math.min(20, Math.ceil((Number(tag(xml, "totalCount")) || 0) / LOST112_PAGE));
          for (const x of xml.match(/<item>[\s\S]*?<\/item>/g) || []) {
            const item = read(x, sido);
            if (item) found.push(item);
          }
        }
        for (const item of found) items.set(item.id, item);
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        // 키가 승인되지 않은 API면 다른 지역도 마찬가지라 바로 그만둔다
        if (/NOT_REGISTERED|ACCESS_DENIED/.test(reason)) throw error;
        failed.push(reason);
        for (const item of previous) if (item.sido === sido && item.date >= oldest) items.set(item.id, item);
      }
    }
  }));
  if (failed.length === Object.keys(LOST112_AREA).length) throw new Error(failed[0]);
  if (failed.length) console.warn(`[lost-found] ${failed.length}개 시·도는 이전 자료를 씁니다: ${failed.join(" / ")}`);
  return [...items.values()];
}

/** 지하철·버스회사·공항·매장 등이 맡아 둔 습득물 */
export const collectPortal = (previous: LostFoundItem[] = []) => collectLost112("LosPtfundInfoInqireService/getPtLosfundInfoAccToClAreaPd", "N_FD_LCT_CD", 14, (x, sido) => {
  const name = cleanItemName(tag(x, "fdPrdtNm"));
  const keeper = tag(x, "depPlace");
  if (!name || !keeper) return null;
  const kind = normalizeKind(tag(x, "prdtClNm"), name);
  const img = tag(x, "fdFilePathImg");
  return {
    id: `portal-${tag(x, "atcId")}-${tag(x, "fdSn")}`, source: "portal", name, keeper, sido, kind,
    date: tag(x, "fdYmd").slice(0, 10),
    status: "보관",
    // 카드·신분증 사진에는 이름이나 번호가 찍혀 있을 수 있어 싣지 않는다
    image: img && !/no_img/.test(img) && kind !== "카드·신분증" ? img : undefined,
  };
}, previous);

/** 잃어버린 사람이 낸 분실신고. 습득물과 섞지 않고 따로 보여 준다. */
export const collectLostReports = (previous: LostFoundItem[] = []) => collectLost112("LostGoodsInfoInqireService/getLostGoodsInfoAccToClAreaPd", "LST_LCT_CD", 7, (x, sido) => {
  const name = cleanItemName(tag(x, "lstPrdtNm"));
  if (!name || !tag(x, "atcId")) return null;
  return {
    id: `lost-${tag(x, "atcId")}`, source: "lost", name, sido,
    keeper: cleanItemName(tag(x, "lstPlace")) || "잃어버린 곳 미상",
    kind: normalizeKind(tag(x, "prdtClNm"), name),
    date: tag(x, "lstYmd").slice(0, 10),
    status: "신고",
  };
}, previous);

/** 공공 데이터를 새로 모아 R2에 저장한다. 한 출처가 실패해도 다른 출처는 남긴다. */
export async function refreshLostFound(previous?: LostFoundSnapshot | null): Promise<LostFoundSnapshot> {
  const keep = (source: LostFoundSource) => (previous?.items || []).filter((it) => it.source === source);
  const warn = (error: unknown) => { console.warn("[lost-found]", error instanceof Error ? error.message : error); return null; };
  const [seoul, police, portal, lost] = await Promise.all([
    collectSeoul().catch(warn),
    collectPolice().catch(() => null),
    collectPortal(keep("portal")).catch(warn),
    collectLostReports(keep("lost")).catch(warn),
  ]);
  // 모두 못 받았으면 받아 둔 자료와 그 시각을 그대로 둔다
  if (!seoul && !portal && !lost && !police?.available && previous?.items.length) return previous;
  const items = [...(seoul ?? keep("seoul")), ...(police?.available ? police.items : keep("police")), ...(portal ?? keep("portal")), ...(lost ?? keep("lost"))]
    .filter((it) => it.date)
    .sort((a, b) => b.date.localeCompare(a.date));
  const snapshot: LostFoundSnapshot = {
    updatedAt: new Date().toISOString(),
    policeAvailable: police?.available ?? previous?.policeAvailable ?? false,
    portalAvailable: portal ? portal.length > 0 : previous?.portalAvailable ?? false,
    lostAvailable: lost ? lost.length > 0 : previous?.lostAvailable ?? false,
    items,
  };
  await putR2JsonObject(LOST_FOUND_KEY, snapshot);
  return snapshot;
}

let memory: { at: number; data: LostFoundSnapshot | null } | null = null;

/** 저장된 묶음을 읽는다 (서버 메모리에 10분 보관). 없으면 처음 한 번 모은다. */
export async function loadLostFound(): Promise<{ data: LostFoundSnapshot | null; stale: boolean }> {
  if (!memory || Date.now() - memory.at > 10 * 60_000) {
    let data = await getR2JsonObject<LostFoundSnapshot | null>(LOST_FOUND_KEY, null).catch(() => null);
    if (!data) data = await refreshLostFound(null).catch(() => null);
    memory = { at: Date.now(), data };
  }
  const data = memory.data;
  const age = data ? Date.now() - Date.parse(data.updatedAt) : Infinity;
  // 비어 있는 묶음(키 미설정·API 장애)은 6시간을 기다리지 않고 10분 뒤 다시 모은다
  const stale = !data || age > LOST_FOUND_STALE_MS || (data.items.length === 0 && age > 10 * 60_000);
  return { data, stale };
}

export function rememberLostFound(data: LostFoundSnapshot) {
  memory = { at: Date.now(), data };
}
