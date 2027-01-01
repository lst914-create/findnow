import type { ListingDetail } from "@/lib/partnerListing";
import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { getR2JsonObject, isR2TransactionArchiveConfigured, listR2TransactionObjectKeys, putR2JsonObject } from "@/lib/r2TransactionArchive";

export const PARTNER_ROOT = "customer-data/partners/v1";
export type PartnerProfile = {
  id: string; role: "realtor" | "business"; display_name: string; owner_name: string; email: string; phone: string; region: string;
  address: string | null; category: string | null; license_number: string | null; business_number: string | null; tagline: string;
  manager_secret_hash: string;
  /** 로그인한 기기마다 새로 발급한 열쇠의 해시 (최근 10개). manager_secret_hash는 신청한 기기의 열쇠. */
  session_secret_hashes?: string[];
  /** 파트너가 신청할 때 정한 로그인 비밀번호 — scrypt "salt:hash". 예전 신청에는 없다. */
  login_password_hash?: string | null;
  public_contact: boolean; status: "pending" | "approved" | "rejected" | "suspended";
  membership_status: "inactive" | "active" | "expired"; membership_expires_at?: string | null; verified: boolean;
  /** 지도 브랜드 핀: 주소를 좌표로 바꿔 저장하고, 약력·커리큘럼·메뉴판 같은 소개를 함께 보여 준다. */
  lat?: number | null; lng?: number | null; pin_title?: string | null; pin_details?: string | null; reviewed_at: string | null; created_at: string; updated_at: string;
  /** 반려 사유 (운영자가 적고 본인에게만 보인다) */
  review_note?: string | null;
  /** 비밀번호 없이 접수된 예전 신청을 새 신청이 대신했을 때(운영자 승인 후), 새 신청의 ID */
  replaced_by?: string | null;
  /** 이 새 신청이 대신하겠다고 요청한 예전 신청 ID들 — 운영자가 승인해야 실제로 대체된다 */
  replaces?: string[] | null;
  /** 테스트 계정이 만든 파트너. 방문자에게는 절대 보이지 않는다. */
  is_test?: boolean;
};
export type PartnerPost = {
  id: string; partner_id: string; kind: "listing" | "coupon" | "event" | "banner"; title: string; body: string; region: string;
  renewal_id?: string | null;
  ends_at?: string | null;
  apartment_id: string | null; price_text: string | null; contact_url: string | null; status: "pending" | "approved" | "rejected" | "archived";
  /** 첨부 사진 (최대 10장, 첫 장이 대표 사진). 값은 "파트너ID/사진ID" — partnerPhotoUrl로 주소를 만든다. */
  photos?: string[];
  /** 아파트 매물의 거래유형·가격·면적·타입·동·층 (예전 매물에는 없다) */
  listing?: ListingDetail | null;
  /** 대상 단지·정비사업 이름 (검수·관리 화면 표시용, 예전 게시물에는 없다) */
  target_name?: string | null;
  /** 반려 사유 (운영자가 적고 본인에게만 보인다) */
  review_note?: string | null;
  created_at: string; updated_at: string;
};

/** 파트너 게시물 사진: 서버에서 webp로 다시 인코딩해 R2에 그대로(gzip 없이) 저장한다. */
export const PARTNER_PHOTO_LIMIT = 10;
const PHOTO_REF = /^[A-Za-z0-9-]{8,64}\/[0-9a-f]{20}$/;
export const isPartnerPhotoRef = (ref: unknown, partnerId?: string): ref is string =>
  typeof ref === "string" && PHOTO_REF.test(ref) && (!partnerId || ref.startsWith(`${partnerId}/`));
export const partnerPhotoKey = (ref: string) => `${PARTNER_ROOT}/photos/${ref}.webp`;
export const partnerPhotoUrl = (ref: string) => `/api/partner-photos?p=${encodeURIComponent(ref)}`;
export type PartnerEvent = { id: string; partner_id: string; post_id: string | null; event_type: "view" | "click" | "lead"; occurred_at: string };

/** 결제 기간이 남아 있는 파트너만 노출·게시할 수 있다 (만료일이 없으면 운영자가 수동으로 켠 기존 파트너). */
export function partnerMembershipLive(profile: Pick<PartnerProfile, "membership_status" | "membership_expires_at">, now = Date.now()) {
  if (profile.membership_status !== "active") return false;
  return !profile.membership_expires_at || Date.parse(profile.membership_expires_at) + 3 * 86400000 > now;
}
/** 방문자에게 보여 줄 파트너인지: 연락처를 공개했고, 시험용 번호(010-0000-0000)로 만든 계정이 아니어야 한다. */
export function isPublicPartner(profile: Pick<PartnerProfile, "public_contact" | "phone" | "is_test">, testViewer = false) {
  if (profile.is_test) return testViewer && Boolean(profile.public_contact);
  return Boolean(profile.public_contact) && !/^010?0{7,8}$/.test(String(profile.phone || "").replace(/\D/g, ""));
}
export function partnerStoreConfigured() { return isR2TransactionArchiveConfigured(); }
export function hashPartnerSecret(secret: string) { return createHash("sha256").update(secret).digest("hex"); }
/** 기기 열쇠가 이 파트너 것인지 — 신청한 기기의 열쇠 또는 로그인으로 받은 열쇠 */
export function partnerSecretMatches(profile: Pick<PartnerProfile, "manager_secret_hash" | "session_secret_hashes">, secret: string | null | undefined) {
  if (!secret) return false;
  const hash = hashPartnerSecret(secret);
  return profile.manager_secret_hash === hash || Boolean(profile.session_secret_hashes?.includes(hash));
}
export function newPartnerSecret() { return randomBytes(32).toString("base64url"); }

/**
 * 파트너 신청서를 검사해 저장할 프로필과 이 기기용 열쇠를 만든다 (저장은 하지 않음).
 * 파트너 센터 신청과 요금제 가입(파트너 요금제)이 같은 규칙을 쓴다.
 */
export function buildPartnerApplication(body: Record<string, unknown>, role: unknown): { profile: PartnerProfile; secret: string } | { error: string } {
  if (role !== "realtor" && role !== "business") return { error: "파트너 유형을 확인해 주세요." };
  const t = (key: string, max: number) => (typeof body[key] === "string" ? (body[key] as string).trim().slice(0, max) : "");
  const missing = [["displayName", role === "realtor" ? "중개사무소명" : "사업장명"], ["ownerName", "담당자명"], ["email", "업무 이메일"], ["phone", "연락처"], ["region", "활동 지역"], ["tagline", "소개"]]
    .filter(([key]) => !t(key, 500)).map(([, label]) => label);
  if (missing.length) return { error: `${missing.join(", ")}을(를) 입력해 주세요.` };
  if (body.publicContact !== true) return { error: "검수 후 연락처·사업장 정보 공개에 동의해 주세요." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t("email", 200))) return { error: "업무 이메일 형식을 확인해 주세요." };
  if (role === "realtor" && !t("licenseNumber", 80)) return { error: "중개사무소 등록번호를 입력해 주세요." };
  if (role === "business" && !t("businessNumber", 40)) return { error: "사업자등록번호를 입력해 주세요." };
  const passwordProblem = partnerPasswordProblem(body.password);
  if (passwordProblem) return { error: passwordProblem };
  const secret = newPartnerSecret();
  const timestamp = new Date().toISOString();
  return {
    secret,
    profile: {
      id: randomUUID(), role,
      display_name: t("displayName", 120), owner_name: t("ownerName", 80),
      email: t("email", 200).toLowerCase(), phone: t("phone", 40), region: t("region", 120),
      address: t("address", 200) || null,
      category: role === "business" ? t("category", 60) || null : null,
      license_number: role === "realtor" ? t("licenseNumber", 80) : null,
      business_number: role === "business" ? t("businessNumber", 40) : null,
      tagline: t("tagline", 500), manager_secret_hash: hashPartnerSecret(secret), login_password_hash: hashPartnerPassword(String(body.password)), public_contact: true,
      status: "pending", membership_status: "inactive", verified: false, reviewed_at: null, created_at: timestamp, updated_at: timestamp,
    } as PartnerProfile,
  };
}

/** 이미 신청이 있을 때 보여줄 안내 */
export function duplicatePartnerMessage(existing: PartnerProfile) {
  const state = existing.status === "pending" ? "검수 대기 중인" : existing.status === "approved" ? "승인된" : "이용 정지된";
  return `같은 ${existing.role === "realtor" ? "중개사무소 등록번호" : "사업자등록번호"} 또는 같은 이메일로 ${state} 파트너 신청이 이미 있습니다. 새로 신청하지 말고 '이미 파트너예요'를 눌러 그때 정한 이메일과 비밀번호를 넣어 주세요. 비밀번호를 잊었다면 고객센터로 문의해 주세요.`;
}
export function hashPartnerPassword(password: string) {
  const salt = randomBytes(16);
  return `${salt.toString("base64url")}:${scryptSync(password, salt, 32).toString("hex")}`;
}
export function verifyPartnerPassword(stored: string | null | undefined, password: string) {
  if (!stored) return false;
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const calculated = scryptSync(password, Buffer.from(salt, "base64url"), 32);
  const expected = Buffer.from(hash, "hex");
  return expected.length === calculated.length && timingSafeEqual(expected, calculated);
}
/** 비밀번호 규칙: 8자 이상, 영문과 숫자 포함 */
export function partnerPasswordProblem(password: unknown) {
  if (typeof password !== "string" || password.length < 8) return "비밀번호는 8자 이상으로 정해 주세요.";
  if (password.length > 100) return "비밀번호가 너무 깁니다.";
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) return "비밀번호에 영문과 숫자를 함께 넣어 주세요.";
  return null;
}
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
  const { manager_secret_hash: _secret, session_secret_hashes: _sessions, login_password_hash: _password, email: _email, license_number: _license, business_number: _businessNumber, review_note: _note, replaces: _replaces, replaced_by: _replacedBy, ...safe } = profile;
  return safe;
}
export function safePartnerOwnerProfile(profile: PartnerProfile) {
  const { manager_secret_hash: _secret, session_secret_hashes: _sessions, login_password_hash: _password, ...safe } = profile;
  return { ...safe, has_login_password: Boolean(_password) };
}
/**
 * 같은 파트너가 두 번 신청했는지 가르는 기준.
 * 1) 같은 유형 + 같은 등록번호(중개사)·사업자번호(학원·식당) — 숫자만 비교
 * 2) 같은 유형 + 같은 이메일 — 이메일이 로그인 아이디라서 한 유형에 하나만 둔다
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
  return Boolean(plain(a.email)) && plain(a.email) === plain(b.email);
}
/** 비밀번호를 정하기 전에 접수돼 아무도 로그인할 수 없는 예전 신청 */
export const isLegacyPartner = (profile: Pick<PartnerProfile, "login_password_hash">) => !profile.login_password_hash;

export function findDuplicatePartner(profiles: PartnerProfile[], candidate: DuplicateCandidate) {
  // 로그인할 수 없는 예전 신청은 막지 않는다 — 다시 신청하면 '대체 요청'이 기록되고, 운영자 승인 때 대체된다(claimLegacyPartners)
  return profiles
    .filter((profile) => !profile.is_test && profile.status !== "rejected" && !isLegacyPartner(profile) && isDuplicatePartner(profile, candidate))
    .sort((x, y) => x.created_at.localeCompare(y.created_at))[0] ?? null;
}

/**
 * 먼저 들어온 신청이 있는 검수 대기 중복 신청을 자동으로 반려하고 저장한다.
 * 새 중복 신청은 POST에서 막히므로, 이전에 쌓인 중복을 정리하는 용도다. 반환값은 정리된 목록.
 */
export async function autoRejectDuplicatePartners(profiles: PartnerProfile[]) {
  const ordered = [...profiles].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const kept: PartnerProfile[] = [];
  const changed: PartnerProfile[] = [];
  for (const profile of ordered) {
    // 운영자가 직접 "다시 검수 대기로" 돌린 신청(reviewed_at 있음)은 건드리지 않는다
    // 대체 요청이 있는 새 신청은 그 예전 신청 때문에 자동 반려하지 않는다 (운영자가 승인 여부를 판단)
    const original = profile.status === "pending" && !profile.is_test && !profile.reviewed_at ? kept.find((other) => !other.is_test && other.status !== "rejected" && !profile.replaces?.includes(other.id) && isDuplicatePartner(other, profile)) : undefined;
    if (original) {
      const now = new Date().toISOString();
      const rejected = { ...profile, status: "rejected" as const, reviewed_at: now, updated_at: now };
      changed.push(rejected);
      kept.push(rejected);
    } else {
      kept.push(profile);
    }
  }
  await Promise.all(changed.map((profile) => savePartnerProfile(profile)));
  const byId = new Map(kept.map((profile) => [profile.id, profile]));
  return profiles.map((profile) => byId.get(profile.id) ?? profile);
}

export function safePartnerAdminProfile(profile: PartnerProfile) {
  const { manager_secret_hash: _secret, session_secret_hashes: _sessions, login_password_hash: _password, ...safe } = profile;
  return { ...safe, has_login_password: Boolean(_password) };
}

// --- 1:1 문의(중개사 채팅)·주민 Q&A(로컬 파트너) 스레드
// 방문자는 처음 문의할 때 받은 스레드 키로만 자기 대화를 열 수 있다(연락처는 파트너에게만 보인다).
export type PartnerMessage = { id: string; from: "visitor" | "partner"; body: string; at: string };
export type PartnerThread = {
  id: string; partner_id: string; kind: "chat" | "qna"; visitor_key_hash: string; /** 로그인하고 보낸 고객의 계정. 파트너에게는 내보내지 않는다 */ account_id?: string | null; visitor_name: string; visitor_contact: string | null;
  subject: string; context: { apartment_id?: string | null; renewal_id?: string | null; post_id?: string | null; label?: string | null };
  status: "open" | "answered" | "closed" | "hidden"; public: boolean; messages: PartnerMessage[];
  partner_unread: number; visitor_unread: number; created_at: string; updated_at: string;
};
const threadKey = (partnerId: string, id: string) => `${PARTNER_ROOT}/threads/${partnerId}/${id}.json.gz`;
export async function getPartnerThread(partnerId: string, id: string) {
  if (!/^[0-9a-f-]{36}$/.test(partnerId) || !/^[0-9a-f-]{36}$/.test(id)) return null;
  return getR2JsonObject<PartnerThread | null>(threadKey(partnerId, id), null);
}
/** keepTime: 대화 내용이 아닌 읽음 표시·계정 연결만 바뀔 때 목록 순서를 그대로 둔다. */
export async function savePartnerThread(thread: PartnerThread, keepTime = false) { if (!keepTime) thread.updated_at = new Date().toISOString(); await putR2JsonObject(threadKey(thread.partner_id, thread.id), thread); }
export function listPartnerThreads(partnerId: string) { return listObjects<PartnerThread>(`${PARTNER_ROOT}/threads/${partnerId}/`); }
export function visitorThread(thread: PartnerThread) {
  const { visitor_key_hash: _k, visitor_contact: _c, account_id: _a, ...rest } = thread;
  void _k; void _c; void _a;
  return rest;
}
/** 파트너에게 보내는 대화: 열람 키와 고객 계정은 뺀다. */
export function partnerThread(thread: PartnerThread) {
  const { visitor_key_hash: _k, account_id: _a, ...rest } = thread;
  void _k; void _a;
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
  return profile && partnerSecretMatches(profile, secret) ? profile : null;
}

/**
 * 새 신청을 저장한 뒤 호출: 같은 사무소·이메일의 '비밀번호 없는 예전 신청'을 대신하겠다는 **요청만** 기록한다.
 * 이메일·등록번호만으로는 본인임을 알 수 없으므로(이메일 인증 없음, 등록번호는 공개 정보)
 * 예전 신청과 멤버십은 여기서 건드리지 않고, 운영자가 새 신청을 승인할 때 applyLegacyReplacement로 옮긴다.
 */
export async function claimLegacyPartners(next: PartnerProfile) {
  const legacy = (await listPartnerProfiles())
    .filter((p) => p.id !== next.id && (p.status === "pending" || p.status === "approved") && isLegacyPartner(p) && isDuplicatePartner(p, next));
  if (!legacy.length) return [];
  next.replaces = legacy.map((p) => p.id);
  next.updated_at = new Date().toISOString();
  await savePartnerProfile(next);
  return next.replaces;
}

/** 운영자가 대체 요청이 있는 새 신청을 승인할 때: 예전 신청을 반려하고 연결된 멤버십을 새 신청으로 옮긴다. */
export async function applyLegacyReplacement(next: PartnerProfile) {
  if (!next.replaces?.length) return [];
  const now = new Date().toISOString();
  const moved: string[] = [];
  for (const id of next.replaces) {
    const old = await getPartnerProfile(id).catch(() => null);
    // 그사이 비밀번호가 생겼거나(본인이 로그인 정보를 정함) 이미 반려됐으면 건드리지 않는다
    if (!old || old.status === "rejected" || !isLegacyPartner(old) || !isDuplicatePartner(old, next)) continue;
    await savePartnerProfile({ ...old, status: "rejected", replaced_by: next.id, reviewed_at: now, updated_at: now });
    moved.push(old.id);
  }
  if (moved.length) {
    const ids = new Set(moved);
    const { listMembers, saveMember } = await import("@/lib/memberStore");
    for (const member of await listMembers().catch(() => [])) {
      if (member.partner_id && ids.has(member.partner_id)) {
        member.partner_id = next.id;
        member.memo = [member.memo, `${now.slice(0, 10)} 운영자 승인으로 예전 파트너 신청을 새 신청(${next.display_name})으로 교체`].filter(Boolean).join("\n").slice(-2000);
        await saveMember(member);
      }
    }
  }
  return moved;
}
