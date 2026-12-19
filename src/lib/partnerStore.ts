import { createHash } from "node:crypto";
import { getR2JsonObject, isR2TransactionArchiveConfigured, listR2TransactionObjectKeys, putR2JsonObject } from "@/lib/r2TransactionArchive";

export const PARTNER_ROOT = "customer-data/partners/v1";
export type PartnerProfile = {
  id: string; role: "realtor" | "business"; display_name: string; owner_name: string; email: string; phone: string; region: string;
  address: string | null; category: string | null; license_number: string | null; business_number: string | null; tagline: string;
  manager_secret_hash: string; public_contact: boolean; status: "pending" | "approved" | "rejected" | "suspended";
  membership_status: "inactive" | "active" | "expired"; membership_expires_at?: string | null; verified: boolean;
  /** 지도 브랜드 핀: 주소를 좌표로 바꿔 저장하고, 약력·커리큘럼·메뉴판 같은 소개를 함께 보여 준다. */
  lat?: number | null; lng?: number | null; pin_title?: string | null; pin_details?: string | null; reviewed_at: string | null; created_at: string; updated_at: string;
};
export type PartnerPost = {
  id: string; partner_id: string; kind: "listing" | "coupon" | "event" | "banner"; title: string; body: string; region: string;
  renewal_id?: string | null;
  ends_at?: string | null;
  apartment_id: string | null; price_text: string | null; contact_url: string | null; status: "pending" | "approved" | "rejected" | "archived";
  created_at: string; updated_at: string;
};
export type PartnerEvent = { id: string; partner_id: string; post_id: string | null; event_type: "view" | "click" | "lead"; occurred_at: string };

/** 결제 기간이 남아 있는 파트너만 노출·게시할 수 있다 (만료일이 없으면 운영자가 수동으로 켠 기존 파트너). */
export function partnerMembershipLive(profile: Pick<PartnerProfile, "membership_status" | "membership_expires_at">, now = Date.now()) {
  if (profile.membership_status !== "active") return false;
  return !profile.membership_expires_at || Date.parse(profile.membership_expires_at) + 3 * 86400000 > now;
}
export function partnerStoreConfigured() { return isR2TransactionArchiveConfigured(); }
export function hashPartnerSecret(secret: string) { return createHash("sha256").update(secret).digest("hex"); }
const profileKey = (id: string) => `${PARTNER_ROOT}/profiles/${id}.json.gz`;
const postKey = (id: string) => `${PARTNER_ROOT}/posts/${id}.json.gz`;
const eventKey = (event: PartnerEvent) => `${PARTNER_ROOT}/events/${event.occurred_at.slice(0, 10)}/${event.id}.json.gz`;

export async function getPartnerProfile(id: string) { return getR2JsonObject<PartnerProfile | null>(profileKey(id), null); }
export async function savePartnerProfile(profile: PartnerProfile) { await putR2JsonObject(profileKey(profile.id), profile); }
export async function getPartnerPost(id: string) { return getR2JsonObject<PartnerPost | null>(postKey(id), null); }
export async function savePartnerPost(post: PartnerPost) { await putR2JsonObject(postKey(post.id), post); }
export async function savePartnerEvent(event: PartnerEvent) { await putR2JsonObject(eventKey(event), event); }

async function listObjects<T>(prefix: string): Promise<T[]> {
  const keys = await listR2TransactionObjectKeys(prefix);
  const objects = await Promise.all(keys.map((key) => getR2JsonObject<T | null>(key, null)));
  return objects.filter((row) => row !== null) as T[];
}
export function listPartnerProfiles() { return listObjects<PartnerProfile>(`${PARTNER_ROOT}/profiles/`); }
export function listPartnerPosts() { return listObjects<PartnerPost>(`${PARTNER_ROOT}/posts/`); }
export async function listPartnerEventsSince(days: number) {
  const results: PartnerEvent[] = [];
  for (let offset = 0; offset < days; offset++) {
    const day = new Date(Date.now() - offset * 86400000).toISOString().slice(0, 10);
    results.push(...await listObjects<PartnerEvent>(`${PARTNER_ROOT}/events/${day}/`));
  }
  return results;
}
export function safePartnerProfile(profile: PartnerProfile) {
  const { manager_secret_hash: _secret, email: _email, license_number: _license, business_number: _businessNumber, ...safe } = profile;
  return safe;
}
export function safePartnerOwnerProfile(profile: PartnerProfile) {
  const { manager_secret_hash: _secret, ...safe } = profile;
  return safe;
}
/**
 * 같은 파트너가 두 번 신청했는지 가르는 기준.
 * 1) 같은 유형 + 같은 등록번호(중개사)·사업자번호(학원·식당) — 숫자만 비교
 * 2) 같은 유형 + 같은 이메일 + 같은 상호 — 번호를 잘못 적은 재신청까지 잡는다
 * 반려된 신청은 다시 신청할 수 있도록 비교에서 뺀다.
 */
type DuplicateCandidate = Pick<PartnerProfile, "role" | "email" | "display_name" | "license_number" | "business_number">;
const digits = (value: string | null | undefined) => (value || "").replace(/\D/g, "");
const plain = (value: string | null | undefined) => (value || "").toLocaleLowerCase().replace(/\s+/g, "");
export function isDuplicatePartner(a: DuplicateCandidate, b: DuplicateCandidate) {
  if (a.role !== b.role) return false;
  const numberA = digits(a.role === "realtor" ? a.license_number : a.business_number);
  const numberB = digits(b.role === "realtor" ? b.license_number : b.business_number);
  if (numberA.length >= 5 && numberA === numberB) return true;
  return Boolean(plain(a.email)) && plain(a.email) === plain(b.email) && plain(a.display_name) === plain(b.display_name);
}
export function findDuplicatePartner(profiles: PartnerProfile[], candidate: DuplicateCandidate) {
  return profiles
    .filter((profile) => profile.status !== "rejected" && isDuplicatePartner(profile, candidate))
    .sort((x, y) => x.created_at.localeCompare(y.created_at))[0] ?? null;
}

export function safePartnerAdminProfile(profile: PartnerProfile) {
  const { manager_secret_hash: _secret, ...safe } = profile;
  return safe;
}

// --- 1:1 문의(중개사 채팅)·주민 Q&A(로컬 파트너) 스레드
// 방문자는 처음 문의할 때 받은 스레드 키로만 자기 대화를 열 수 있다(연락처는 파트너에게만 보인다).
export type PartnerMessage = { id: string; from: "visitor" | "partner"; body: string; at: string };
export type PartnerThread = {
  id: string; partner_id: string; kind: "chat" | "qna"; visitor_key_hash: string; visitor_name: string; visitor_contact: string | null;
  subject: string; context: { apartment_id?: string | null; renewal_id?: string | null; post_id?: string | null; label?: string | null };
  status: "open" | "answered" | "closed" | "hidden"; public: boolean; messages: PartnerMessage[];
  partner_unread: number; visitor_unread: number; created_at: string; updated_at: string;
};
const threadKey = (partnerId: string, id: string) => `${PARTNER_ROOT}/threads/${partnerId}/${id}.json.gz`;
export async function getPartnerThread(partnerId: string, id: string) {
  if (!/^[0-9a-f-]{36}$/.test(partnerId) || !/^[0-9a-f-]{36}$/.test(id)) return null;
  return getR2JsonObject<PartnerThread | null>(threadKey(partnerId, id), null);
}
export async function savePartnerThread(thread: PartnerThread) { thread.updated_at = new Date().toISOString(); await putR2JsonObject(threadKey(thread.partner_id, thread.id), thread); }
export function listPartnerThreads(partnerId: string) { return listObjects<PartnerThread>(`${PARTNER_ROOT}/threads/${partnerId}/`); }
export function visitorThread(thread: PartnerThread) {
  const { visitor_key_hash: _k, visitor_contact: _c, ...rest } = thread;
  void _k; void _c;
  return rest;
}
export function publicQna(thread: PartnerThread) {
  return { id: thread.id, subject: thread.subject, visitor_name: thread.visitor_name.slice(0, 1) + "**", created_at: thread.created_at,
    messages: thread.messages.map(({ from, body, at }) => ({ from, body, at })) };
}

// --- 고객 DB (중개사): 문의에서 자동으로 쌓이고, 직접 추가·단계 관리·메모를 할 수 있다.
export type PartnerCustomer = {
  id: string; name: string; contact: string; source: "chat" | "manual"; thread_id: string | null; interest: string;
  stage: "신규" | "상담중" | "방문예약" | "계약" | "보류" | "종료"; memo: string; next_action_at: string | null; created_at: string; updated_at: string;
};
export const CUSTOMER_STAGES: PartnerCustomer["stage"][] = ["신규", "상담중", "방문예약", "계약", "보류", "종료"];
const customersKey = (partnerId: string) => `${PARTNER_ROOT}/customers/${partnerId}.json.gz`;
export async function getPartnerCustomers(partnerId: string) {
  return (await getR2JsonObject<{ customers: PartnerCustomer[] } | null>(customersKey(partnerId), null))?.customers || [];
}
export async function savePartnerCustomers(partnerId: string, customers: PartnerCustomer[]) {
  await putR2JsonObject(customersKey(partnerId), { customers, updated_at: new Date().toISOString() });
}

/** 파트너 관리 키 확인. 성공하면 프로필을 돌려준다. */
export async function authenticatePartner(partnerId: unknown, secret: string | null) {
  if (typeof partnerId !== "string" || !secret) return null;
  const profile = await getPartnerProfile(partnerId).catch(() => null);
  return profile && profile.manager_secret_hash === hashPartnerSecret(secret) ? profile : null;
}
