/**
 * 고객센터 챗봇이 답하지 못한 문의를 운영자에게 넘기는 저장소.
 * R2 customer-data/support/v1/{id}.json 에 한 건씩 둔다. IP·쿠키는 저장하지 않는다.
 */
import { randomBytes } from "node:crypto";
import { getR2JsonObject, isR2TransactionArchiveConfigured, listR2TransactionObjectKeys, putR2JsonObject } from "@/lib/r2TransactionArchive";

export const SUPPORT_ROOT = "customer-data/support/v1";

export const SUPPORT_TOPICS = ["요금·결제", "회원·계정", "파트너", "데이터 오류", "광고·제휴", "기타"] as const;
export type SupportTopic = (typeof SUPPORT_TOPICS)[number];

export type SupportTicket = {
  id: string;
  createdAt: string;
  topic: SupportTopic;
  message: string;
  /** 회신받을 이메일 또는 전화 (선택) */
  contact: string | null;
  /** 문의를 남긴 페이지 경로 */
  page: string | null;
  /** 챗봇이 먼저 보여준 답변 id — 어떤 안내가 부족했는지 보려고 남긴다 */
  faqShown: string[];
  status: "open" | "done";
  adminNote: string | null;
  doneAt: string | null;
};

export function supportStoreConfigured() {
  return isR2TransactionArchiveConfigured();
}

function ticketKey(id: string) {
  return `${SUPPORT_ROOT}/${id}.json`;
}

export function newSupportTicketId(now = new Date()) {
  const day = now.toISOString().slice(0, 10).replace(/-/g, "");
  return `cs-${day}-${randomBytes(4).toString("hex")}`;
}

export async function saveSupportTicket(ticket: SupportTicket) {
  await putR2JsonObject(ticketKey(ticket.id), ticket);
}

export async function getSupportTicket(id: string) {
  if (!/^cs-\d{8}-[0-9a-f]{8}$/.test(id)) return null;
  return getR2JsonObject<SupportTicket | null>(ticketKey(id), null);
}

export async function listSupportTickets() {
  const keys = await listR2TransactionObjectKeys(`${SUPPORT_ROOT}/`);
  const rows = await Promise.all(keys.filter((key) => key.endsWith(".json")).map((key) => getR2JsonObject<SupportTicket | null>(key, null)));
  return rows.filter((row): row is SupportTicket => Boolean(row)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
