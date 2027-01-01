/**
 * 관심 단지(Watchlist) & 단지 비교(Compare) 클라이언트 스토어
 *
 * - 비로그인: 이 브라우저(localStorage)에만 저장
 * - 로그인: 계정에도 저장하고, 관심 단지에 새로 나온 매매 거래를 받아 온다 (/api/watchlist)
 */

"use client";

import { getStoredUser, isRealAccount } from "@/lib/authStore";
import { STORAGE_KEYS, MAX_COMPARE_COUNT, MAX_WATCH_COUNT } from "@/types/watchlist";
import type { WatchlistItem, CompareState, NewSale } from "@/types/watchlist";

// ────────────────────────────────────────────────────────────────
// 이벤트 이미터 (구독 패턴)
// ────────────────────────────────────────────────────────────────

type Listener = () => void;
const listeners = new Set<Listener>();

function notify() {
  listeners.forEach((l) => l());
}

export function subscribeWatchlist(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// ────────────────────────────────────────────────────────────────
// localStorage 헬퍼
// ────────────────────────────────────────────────────────────────

function safeRead<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function safeWrite(key: string, value: unknown): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // 용량 초과 등
  }
}

// ────────────────────────────────────────────────────────────────
// 관심 단지 API
// ────────────────────────────────────────────────────────────────

export function getWatchlist(): WatchlistItem[] {
  return safeRead<WatchlistItem[]>(STORAGE_KEYS.WATCHLIST, []);
}

export function isWatched(aptId: string): boolean {
  return getWatchlist().some((w) => w.aptId === aptId);
}

/** 저장했으면 true. 이미 50개면 저장하지 않고 알려 준다. */
export function addToWatchlist(item: Omit<WatchlistItem, "savedAt" | "alertEnabled">): boolean {
  const list = getWatchlist();
  if (list.some((w) => w.aptId === item.aptId)) return true;
  if (list.length >= MAX_WATCH_COUNT) {
    window.alert(`관심 단지는 ${MAX_WATCH_COUNT}개까지 저장할 수 있습니다. 보지 않는 단지를 지운 뒤 다시 눌러 주세요.`);
    return false;
  }
  const newItem: WatchlistItem = {
    ...item,
    savedAt: new Date().toISOString(),
    alertEnabled: false,
  };
  safeWrite(STORAGE_KEYS.WATCHLIST, [newItem, ...list]);
  queueChange(newItem, null);
  notify();
  window.dispatchEvent(new Event(WATCH_ADDED));
  return true;
}

export function removeFromWatchlist(aptId: string): void {
  const updated = getWatchlist().filter((w) => w.aptId !== aptId);
  safeWrite(STORAGE_KEYS.WATCHLIST, updated);
  queueChange(null, aptId);
  notify();
}

export function toggleWatchlist(item: Omit<WatchlistItem, "savedAt" | "alertEnabled">): boolean {
  if (isWatched(item.aptId)) {
    removeFromWatchlist(item.aptId);
    return false;
  } else {
    return addToWatchlist(item);
  }
}

export function updateWatchlistNote(aptId: string, note: string): void {
  const updated = getWatchlist().map((w) =>
    w.aptId === aptId ? { ...w, note } : w
  );
  safeWrite(STORAGE_KEYS.WATCHLIST, updated);
  notify();
}

export function setAlertEnabled(aptId: string, enabled: boolean): void {
  const updated = getWatchlist().map((w) =>
    w.aptId === aptId ? { ...w, alertEnabled: enabled } : w
  );
  safeWrite(STORAGE_KEYS.WATCHLIST, updated);
  notify();
}

export function updateWatchlistPriceBaseline(aptId: string, price: number): void {
  const updated = getWatchlist().map((w) =>
    w.aptId === aptId ? { ...w, priceAtSave: price } : w
  );
  safeWrite(STORAGE_KEYS.WATCHLIST, updated);
  notify();
}

// ────────────────────────────────────────────────────────────────
// 계정 저장과 새 거래
// ────────────────────────────────────────────────────────────────

type WatchNews = Record<string, NewSale[]>;
/** account가 비어 있으면 아직 계정과 맞춘 적이 없는 브라우저다 */
type SyncState = { account: string; add: WatchlistItem[]; remove: string[]; news: WatchNews; at: number };
const NO_SYNC: SyncState = { account: "", add: [], remove: [], news: {}, at: 0 };
const SYNC_EVERY = 10 * 60_000;

const readSync = () => ({ ...NO_SYNC, ...safeRead<Partial<SyncState>>(STORAGE_KEYS.WATCH_SYNC, {}) });
const writeSync = (next: SyncState) => safeWrite(STORAGE_KEYS.WATCH_SYNC, next);

/** 관심 단지를 저장·삭제할 때마다 계정에 보낼 변경을 적어 두고 바로 보낸다. 실패하면 남겨 두었다가 다음에 보낸다. */
function queueChange(added: WatchlistItem | null, removedId: string | null) {
  const user = getStoredUser();
  if (!isRealAccount(user)) return;
  const sync = readSync();
  const id = added?.aptId || removedId || "";
  if (sync.account === user?.id) {
    const news = { ...sync.news };
    if (removedId) delete news[removedId];
    writeSync({
      ...sync, news,
      add: [...sync.add.filter((item) => item.aptId !== id), ...(added ? [added] : [])],
      remove: [...sync.remove.filter((row) => row !== id), ...(removedId ? [removedId] : [])],
    });
  }
  void syncWatchlist({ force: true });
}

async function runSync(force: boolean, read?: Record<string, string[]>): Promise<void> {
  const user = getStoredUser();
  let sync = readSync();
  if (!isRealAccount(user) || !user) {
    // 로그아웃: 계정에 저장된 목록을 이 브라우저에 남기지 않는다 (함께 쓰는 컴퓨터)
    if (sync.account) { safeWrite(STORAGE_KEYS.WATCHLIST, []); writeSync(NO_SYNC); notify(); }
    return;
  }
  if (sync.account && sync.account !== user.id) { safeWrite(STORAGE_KEYS.WATCHLIST, []); sync = NO_SYNC; writeSync(sync); }
  if (!force && sync.account && !sync.add.length && !sync.remove.length && Date.now() - sync.at < SYNC_EVERY) return;

  const first = !sync.account;
  const sentLocal = getWatchlist();
  const response = await fetch("/api/watchlist", {
    method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store", credentials: "same-origin",
    body: JSON.stringify(first ? { merge: sentLocal, read } : { add: sync.add, remove: sync.remove, read }),
  });
  if (!response.ok) return;
  const data = (await response.json()) as { items: (Omit<WatchlistItem, "alertEnabled"> & { news: NewSale[] })[] };
  if (getStoredUser()?.id !== user.id) return; // 기다리는 동안 로그아웃했다

  // 기다리는 동안 바뀐 것은 아직 계정에 없으므로 남겨 두고, 받은 목록에도 덧입힌다
  const now = readSync(), local = getWatchlist();
  const before = first ? { add: sentLocal, remove: [] as string[] } : sync;
  const add = (first ? local : now.add).filter((item) => !before.add.some((row) => row.aptId === item.aptId && row.savedAt === item.savedAt));
  const remove = first ? sentLocal.filter((item) => !local.some((row) => row.aptId === item.aptId)).map((item) => item.aptId) : now.remove.filter((id) => !before.remove.includes(id));
  const mine = new Map(local.map((item) => [item.aptId, item]));
  const items = data.items.filter((item) => !remove.includes(item.aptId)).map(({ news: _news, ...item }): WatchlistItem => {
    const here = mine.get(item.aptId); // 알림 켜기·기준 가격·메모는 이 기기의 설정을 그대로 둔다
    return { ...item, alertEnabled: here?.alertEnabled || false, priceAtSave: here?.priceAtSave || item.priceAtSave, ...(here?.note ? { note: here.note } : {}) };
  });
  safeWrite(STORAGE_KEYS.WATCHLIST, [...add.filter((item) => !items.some((row) => row.aptId === item.aptId)), ...items]);
  const news = Object.fromEntries(data.items.filter((item) => item.news.length && !remove.includes(item.aptId)).map((item) => [item.aptId, item.news]));
  writeSync({ account: user.id, add, remove, news, at: Date.now() });
  notify();
}

let syncing: Promise<void> = Promise.resolve();
/** 계정과 맞춘다. 바뀐 것이 없으면 10분에 한 번만 서버에 묻는다. 겹쳐 부르면 차례대로 처리한다. */
export function syncWatchlist({ force = false, read }: { force?: boolean; read?: Record<string, string[]> } = {}): Promise<void> {
  syncing = syncing.then(() => runSync(force, read)).catch(() => undefined);
  return syncing;
}

export const getWatchNews = () => readSync().news;

/** 화면에 보여 준 새 거래를 확인한 것으로 적는다. */
export function markWatchNewsRead(news: WatchNews) {
  const read = Object.fromEntries(Object.entries(news).map(([id, sales]) => [id, sales.map((sale) => sale.id)]));
  if (!Object.keys(read).length) return;
  writeSync({ ...readSync(), news: {} });
  notify();
  void syncWatchlist({ force: true, read });
}

export const OPEN_WATCHLIST = "findnow-open-watchlist";
/** 관심 단지를 새로 저장했다 */
export const WATCH_ADDED = "findnow-watch-added";
export const openWatchlist = () => window.dispatchEvent(new Event(OPEN_WATCHLIST));

// ────────────────────────────────────────────────────────────────
// 단지 비교 API
// ────────────────────────────────────────────────────────────────

const DEFAULT_COMPARE: CompareState = {
  selectedIds: [],
  activeCategory: "기본정보",
  panelOpen: false,
};

export function getCompareState(): CompareState {
  return safeRead<CompareState>(STORAGE_KEYS.COMPARE, DEFAULT_COMPARE);
}

export function isInCompare(aptId: string): boolean {
  return getCompareState().selectedIds.includes(aptId);
}

export function addToCompare(aptId: string): boolean {
  const state = getCompareState();
  if (state.selectedIds.includes(aptId)) return false;
  if (state.selectedIds.length >= MAX_COMPARE_COUNT) return false;
  safeWrite(STORAGE_KEYS.COMPARE, {
    ...state,
    selectedIds: [...state.selectedIds, aptId],
    panelOpen: true,
  });
  notify();
  return true;
}

export function removeFromCompare(aptId: string): void {
  const state = getCompareState();
  safeWrite(STORAGE_KEYS.COMPARE, {
    ...state,
    selectedIds: state.selectedIds.filter((id) => id !== aptId),
    panelOpen: state.selectedIds.length > 1,
  });
  notify();
}

/** 비교 목록을 통째로 바꾼다. */
export function setCompareIds(ids: string[]): void {
  safeWrite(STORAGE_KEYS.COMPARE, { ...getCompareState(), selectedIds: [...new Set(ids)].slice(0, MAX_COMPARE_COUNT) });
  notify();
}

export function clearCompare(): void {
  safeWrite(STORAGE_KEYS.COMPARE, DEFAULT_COMPARE);
  notify();
}

export function setCompareCategory(category: CompareState["activeCategory"]): void {
  const state = getCompareState();
  safeWrite(STORAGE_KEYS.COMPARE, { ...state, activeCategory: category });
  notify();
}

// ────────────────────────────────────────────────────────────────
// React Hook
// ────────────────────────────────────────────────────────────────

import { useState, useEffect } from "react";

export function useWatchlist() {
  const [items, setItems] = useState<WatchlistItem[]>([]);
  const [compareState, setCompareState] = useState<CompareState>(DEFAULT_COMPARE);
  const [news, setNews] = useState<WatchNews>({});

  useEffect(() => {
    const load = () => {
      setItems(getWatchlist());
      setCompareState(getCompareState());
      setNews(readSync().news);
    };
    load();

    // 이 탭의 변경과 다른 탭의 변경을 모두 따라간다
    const stop = subscribeWatchlist(load);
    const onStorage = (event: StorageEvent) => { if (event.key?.startsWith("chajwo_")) load(); };
    window.addEventListener("storage", onStorage);
    return () => { stop(); window.removeEventListener("storage", onStorage); };
  }, []);

  return {
    watchlist: items,
    news,
    newsCount: Object.values(news).reduce((sum, sales) => sum + sales.length, 0),
    compareState,
    isWatched,
    isInCompare,
    toggleWatchlist,
    addToCompare,
    removeFromCompare,
    clearCompare,
    setCompareCategory,
    updateWatchlistNote,
    setAlertEnabled,
    watchlistCount: items.length,
    compareCount: compareState.selectedIds.length,
  };
}
