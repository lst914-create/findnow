"use client";

// 방문자가 보낸 문의의 열람 키는 이 브라우저에만 저장된다 (서버에는 해시만 있다).
export type SavedInquiry = { partnerId: string; threadId: string; key: string; partnerName: string; subject: string; kind: "chat" | "qna"; createdAt: string };
const KEY = "findnow_inquiries_v1";

export function savedInquiries(): SavedInquiry[] {
  if (typeof window === "undefined") return [];
  try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { return []; }
}
export function rememberInquiry(row: SavedInquiry) {
  const rows = [row, ...savedInquiries().filter((r) => r.threadId !== row.threadId)].slice(0, 100);
  localStorage.setItem(KEY, JSON.stringify(rows));
}
export function forgetInquiry(threadId: string) {
  localStorage.setItem(KEY, JSON.stringify(savedInquiries().filter((r) => r.threadId !== threadId)));
}
