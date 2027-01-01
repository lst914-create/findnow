import type { NextRequest } from "next/server";
import { accountFromRequest } from "@/lib/accountStore";
import { getPartnerThread, hashPartnerSecret, savePartnerThread, type PartnerThread } from "@/lib/partnerStore";
import { deleteR2Object, getR2JsonObject, putR2JsonObject } from "@/lib/r2TransactionArchive";

// 로그인한 고객이 보낸 문의 목록. 대화 내용은 파트너 문의함(partnerStore)에 있고 여기에는 어디 있는지만 적는다.
export type InquiryRef = { partnerId: string; threadId: string; partnerName: string; subject: string; kind: "chat" | "qna"; createdAt: string };
const MAX = 100;
const inquiriesKey = (accountId: string) => `customer-data/inquiries/v1/${accountId}.json.gz`;

export const getAccountInquiries = (accountId: string) => getR2JsonObject<InquiryRef[]>(inquiriesKey(accountId), []);

export async function addAccountInquiries(accountId: string, refs: InquiryRef[]) {
  if (!refs.length) return;
  const ids = new Set(refs.map((ref) => ref.threadId));
  const rows = [...refs, ...(await getAccountInquiries(accountId)).filter((row) => !ids.has(row.threadId))];
  await putR2JsonObject(inquiriesKey(accountId), rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, MAX));
}

/** 목록에서만 뺀다. 파트너가 받은 대화는 그대로 남는다. */
export async function removeAccountInquiry(accountId: string, threadId: string) {
  const rows = await getAccountInquiries(accountId);
  const row = rows.find((item) => item.threadId === threadId);
  if (!row) return;
  const thread = await getPartnerThread(row.partnerId, threadId);
  if (thread?.account_id === accountId) { thread.account_id = null; await savePartnerThread(thread, true); }
  await putR2JsonObject(inquiriesKey(accountId), rows.filter((item) => item.threadId !== threadId));
}

/** 탈퇴: 문의와 계정의 연결을 끊고 목록을 지운다. */
export async function deleteAccountInquiries(accountId: string) {
  const rows = await getAccountInquiries(accountId);
  if (!rows.length) return;
  for (const row of rows) {
    const thread = await getPartnerThread(row.partnerId, row.threadId);
    if (thread?.account_id === accountId) { thread.account_id = null; await savePartnerThread(thread, true); }
  }
  await deleteR2Object(inquiriesKey(accountId));
}

export const visitorKeyMatches = (thread: PartnerThread, key: unknown) =>
  typeof key === "string" && key.length > 0 && thread.visitor_key_hash === hashPartnerSecret(key);

/** 문의를 보낸 사람인지: 보낸 브라우저의 열람 키가 맞거나, 로그인한 계정이 보낸 문의다. */
export async function isThreadVisitor(request: NextRequest, thread: PartnerThread) {
  if (visitorKeyMatches(thread, request.headers.get("x-visitor-key"))) return true;
  if (!thread.account_id) return false;
  return (await accountFromRequest(request))?.id === thread.account_id;
}
