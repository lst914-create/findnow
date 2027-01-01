"use client";

import { useSyncExternalStore } from "react";
import { getStoredUser, isRealAccount } from "@/lib/authStore";

// 방문자가 보낸 문의의 열람 키는 이 브라우저에만 저장된다 (서버에는 해시만 있다).
// 로그인하고 보낸 문의는 계정에도 저장돼 다른 기기에서는 키 없이(key: "") 연다.
export type SavedInquiry = { partnerId: string; threadId: string; key: string; partnerName: string; subject: string; kind: "chat" | "qna"; createdAt: string };
export type MyInquiry = SavedInquiry & { closed: boolean; answered: boolean; unread: number; inAccount: boolean };
type State = { rows: MyInquiry[]; loggedIn: boolean; loaded: boolean; failed: boolean };

const KEY = "findnow_inquiries_v1";
const EMPTY: State = { rows: [], loggedIn: false, loaded: false, failed: false };
let state = EMPTY, lastAt = 0, sequence = 0;
const listeners = new Set<() => void>();
const publish = (next: State) => { state = next; listeners.forEach((listener) => listener()); };

export function savedInquiries(): SavedInquiry[] {
  if (typeof window === "undefined") return [];
  try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { return []; }
}
export function rememberInquiry(row: SavedInquiry) {
  const rows = [row, ...savedInquiries().filter((r) => r.threadId !== row.threadId)].slice(0, 100);
  try { localStorage.setItem(KEY, JSON.stringify(rows)); } catch { /* 저장할 수 없는 브라우저: 로그인했다면 계정에는 남는다 */ }
}
export async function forgetInquiry(row: MyInquiry) {
  if (row.inAccount) {
    const response = await fetch(`/api/partner-threads/mine?threadId=${row.threadId}`, { method: "DELETE" });
    if (!response.ok) throw new Error("목록에서 지우지 못했습니다.");
  }
  try { localStorage.setItem(KEY, JSON.stringify(savedInquiries().filter((r) => r.threadId !== row.threadId))); } catch { /* 위와 같음 */ }
  publish({ ...state, rows: state.rows.filter((r) => r.threadId !== row.threadId) });
}

/** 내 문의와 새 답변 수를 다시 읽는다. 보낸 문의도 로그인도 없으면 서버에 묻지 않는다. 자동 확인은 1분에 한 번까지. */
export async function refreshInquiries({ force = false, link = false } = {}): Promise<State> {
  const local = savedInquiries();
  if (!local.length && !isRealAccount(getStoredUser())) {
    sequence++; lastAt = 0;
    publish({ ...EMPTY, loaded: true });
    return state;
  }
  if (!force && Date.now() - lastAt < 60_000) return state;
  lastAt = Date.now();
  const turn = ++sequence;
  try {
    const response = await fetch("/api/partner-threads/mine", { method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store",
      body: JSON.stringify({ link, rows: local.map(({ partnerId, threadId, key }) => ({ partnerId, threadId, key })) }) });
    if (!response.ok) throw new Error();
    const data = (await response.json()) as { rows: Omit<MyInquiry, "key">[]; loggedIn: boolean };
    if (turn !== sequence) return state;
    const byId = new Map(local.map((row) => [row.threadId, row]));
    publish({ loggedIn: data.loggedIn, loaded: true, failed: false, rows: data.rows.map((row) => {
      const mine = byId.get(row.threadId);
      return { ...row, key: mine?.key || "", partnerName: row.partnerName || mine?.partnerName || "상담" };
    }) });
  } catch { if (turn === sequence) publish({ ...state, loaded: true, failed: true }); }
  return state;
}
export function markInquiryRead(threadId: string) {
  if (state.rows.some((row) => row.threadId === threadId && row.unread)) publish({ ...state, rows: state.rows.map((row) => (row.threadId === threadId ? { ...row, unread: 0 } : row)) });
}

/** 같은 파트너와 이어 갈 대화. 지금 보는 매물의 대화가 있으면 그것을, 없으면 가장 최근 대화를 고른다. */
export function findOngoing(rows: SavedInquiry[], partnerId: string, kind: "chat" | "qna", label?: string): SavedInquiry | null {
  const same = rows.filter((row) => row.partnerId === partnerId && row.kind === kind && !(row as Partial<MyInquiry>).closed);
  return same.find((row) => row.subject === label) || same[0] || null;
}

const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const useInquiries = () => useSyncExternalStore(subscribe, () => state, () => EMPTY);
export const useUnreadInquiries = () => useInquiries().rows.reduce((sum, row) => sum + row.unread, 0);
