import "server-only";
import { createHash } from "node:crypto";
import { unstable_cache } from "next/cache";
import { APARTMENTS_DATA, getApartmentIdsForCanonicalId, getCanonicalApartmentId } from "@/lib/apartments";
import { deleteR2Object, getR2JsonObject, putR2JsonObject } from "@/lib/r2TransactionArchive";
import { readApartmentRows } from "@/lib/verifiedSales";
import { MAX_WATCH_COUNT, type NewSale } from "@/types/watchlist";

// 로그인한 회원의 관심 단지. 계정마다 파일 하나에 목록과 '어디까지 확인했는지'를 적는다.
type SavedWatch = {
  aptId: string; aptName: string; region: string; district: string; savedAt: string; priceAtSave?: number;
  /** 이 날짜까지 수집된 거래는 확인했다. 같은 날 더 늦게 들어온 거래를 놓치지 않게, 그날 이미 본 거래는 seenIds에 적는다. */
  since: string;
  seenIds: string[];
};
export type WatchRequest = { merge?: unknown; add?: unknown; remove?: unknown; read?: unknown };

const DAY = 86_400_000;
const RECENT_DAYS = 60; // 계약한 지 오래된 거래는 자료를 다시 정리하며 들어온 것이라 '새 거래'로 알리지 않는다
const MAX_SINCE_DAYS = 30;
const MAX_SALES = 30;
const keyOf = (accountId: string) => `customer-data/watchlist/v1/${accountId}.json.gz`;
const kstDay = (at = Date.now()) => new Date(at + 9 * 3600_000).toISOString().slice(0, 10);
const byId = new Map(APARTMENTS_DATA.map((apt) => [apt.id, apt]));

type StoredRow = Awaited<ReturnType<typeof readApartmentRows>>[number] & { seen_at?: string };

export const WATCH_SALES_TAG = "watch-sales";

/** 단지에 최근 새로 수집된 매매 거래 */
async function readRecentSales(id: string): Promise<(NewSale & { seen: string })[]> {
  const from = kstDay(Date.now() - RECENT_DAYS * DAY);
  const years = [...new Set([Number(from.slice(0, 4)), Number(kstDay().slice(0, 4))])];
  const rows = (await readApartmentRows(id, getApartmentIdsForCanonicalId(id), years)) as StoredRow[];
  return rows
    .filter((row) => row.seen_at && ["매매", "입주권", "분양권"].includes(String(row.trade_type)) && !row.is_canceled && !row.cancel_date
      && Number(row.price) > 0 && String(row.deal_date) >= from)
    .map((row) => ({
      id: createHash("sha256").update(String(row.source_record_id || row.id)).digest("hex").slice(0, 12),
      seen: String(row.seen_at), date: String(row.deal_date).slice(0, 10), price: Number(row.price),
      areaSqm: Number(row.area_sqm) || 0, floor: Number(row.floor) || null, type: String(row.trade_type),
    }))
    .sort((a, b) => b.seen.localeCompare(a.seen) || b.date.localeCompare(a.date))
    .slice(0, MAX_SALES);
}
/** 거래 자료는 하루 한 번 바뀌므로 결과를 3시간 동안 모두가 함께 쓴다. */
const loadRecentSales = unstable_cache(readRecentSales, ["watch-sales-v1"], { revalidate: 10_800, tags: [WATCH_SALES_TAG] });

/** 못 읽으면 null. '새 거래 없음'과 구분한다. */
const recentSales = (aptId: string, fresh = false) => byId.has(getCanonicalApartmentId(aptId))
  ? (fresh ? readRecentSales : loadRecentSales)(getCanonicalApartmentId(aptId)).catch(() => null)
  : Promise.resolve(null);

const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");
const validId = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{3,100}$/.test(value);

function toSaved(raw: unknown): SavedWatch | null {
  const row = (raw || {}) as Record<string, unknown>;
  if (!validId(row.aptId)) return null;
  const apt = byId.get(getCanonicalApartmentId(row.aptId));
  const aptName = apt?.name || text(row.aptName, 60);
  if (!aptName) return null;
  const at = Date.parse(String(row.savedAt));
  const price = Number(row.priceAtSave);
  return {
    aptId: row.aptId, aptName, region: apt?.region || text(row.region, 30), district: apt?.district || text(row.district, 30),
    savedAt: new Date(at > 0 && at <= Date.now() ? at : Date.now()).toISOString(),
    ...(price > 0 && price < 1e8 ? { priceAtSave: Math.round(price) } : {}),
    since: kstDay(), seenIds: [],
  };
}

const list = (value: unknown) => (Array.isArray(value) ? value.slice(0, MAX_WATCH_COUNT * 2) : []);
const isNew = (sale: { id: string; seen: string }, watch: SavedWatch) => sale.seen > watch.since || (sale.seen === watch.since && !watch.seenIds.includes(sale.id));

/** 바뀐 내용을 반영하고, 지금 목록과 단지별 새 거래를 돌려준다. */
export async function syncWatchlist(accountId: string, request: WatchRequest) {
  const today = kstDay();
  let rows = await getR2JsonObject<SavedWatch[]>(keyOf(accountId), []);
  let changed = false;

  const removed = new Set(list(request.remove).filter(validId));
  if (rows.some((row) => removed.has(row.aptId))) { rows = rows.filter((row) => !removed.has(row.aptId)); changed = true; }

  const insert = async (raw: unknown, merge: boolean) => {
    const item = toSaved(raw);
    if (!item || rows.length >= MAX_WATCH_COUNT || rows.some((row) => row.aptId === item.aptId)) return;
    if (merge) {
      // 이 기기에만 저장해 두었던 단지: 저장한 뒤 나온 거래부터 새 거래로 본다
      const oldest = kstDay(Date.now() - MAX_SINCE_DAYS * DAY), saved = kstDay(Date.parse(item.savedAt));
      item.since = saved > oldest ? saved : oldest;
    }
    if (item.since === today) item.seenIds = ((await recentSales(item.aptId)) || []).filter((sale) => sale.seen === today).map((sale) => sale.id);
    rows.push(item);
    changed = true;
  };
  for (const raw of list(request.add)) await insert(raw, false);
  for (const raw of list(request.merge)) await insert(raw, true);

  const read = request.read && typeof request.read === "object" ? (request.read as Record<string, unknown>) : {};
  for (const row of rows) {
    const ids = Array.isArray(read[row.aptId]) ? (read[row.aptId] as unknown[]).filter((id): id is string => typeof id === "string" && /^[0-9a-f]{12}$/.test(id)).slice(0, MAX_SALES) : [];
    if (!ids.length) continue;
    row.seenIds = [...new Set([...(row.since === today ? row.seenIds : []), ...ids])].slice(-100);
    row.since = today;
    changed = true;
  }

  if (changed) {
    rows.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
    await putR2JsonObject(keyOf(accountId), rows);
  }
  return withNews(rows, false);
}

/** 저장한 단지와 아직 확인하지 않은 새 거래. fresh면 저장해 둔 결과를 쓰지 않고 지금 자료를 읽는다. */
export const watchNews = async (accountId: string, { fresh = false } = {}) => withNews(await getR2JsonObject<SavedWatch[]>(keyOf(accountId), []), fresh);

function withNews(rows: SavedWatch[], fresh: boolean) {
  return Promise.all(rows.map(async (row) => {
    const sales = ((await recentSales(row.aptId, fresh)) || []).filter((sale) => isNew(sale, row));
    return {
      aptId: row.aptId, aptName: row.aptName, region: row.region, district: row.district, savedAt: row.savedAt, priceAtSave: row.priceAtSave,
      news: sales.map((sale): NewSale => ({ id: sale.id, date: sale.date, price: sale.price, areaSqm: sale.areaSqm, floor: sale.floor, type: sale.type })),
    };
  }));
}

/** 탈퇴: 저장한 관심 단지를 지운다. */
export const deleteAccountWatchlist = (accountId: string) => deleteR2Object(keyOf(accountId));
