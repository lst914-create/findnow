// 유료 회원 원장 (서버 전용). 결제·기간·권한의 근거는 브라우저가 아니라 이 기록이다.
//
// 흐름: 신청(pending) → 운영자가 입금·결제를 확인해 결제 기록 추가(active, 이용 기간 연장)
//       → 기간이 지나면 자동으로 권한 종료(expired). 해지·환불·정지도 운영자가 기록으로 남긴다.
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { getR2JsonObject, isR2TransactionArchiveConfigured, listR2TransactionObjectKeys, putR2JsonObject } from "@/lib/r2TransactionArchive";
import { PLAN_PRICES, planFeatures, type FeatureKey, type PaidPlan } from "@/lib/entitlements";

export const MEMBER_ROOT = "customer-data/members/v1";
export const MEMBER_COOKIE = "findnow_member";
export const MEMBER_SESSION_DAYS = 30;
const GRACE_DAYS = 3; // 만료 후 연장 입금 확인까지 기다려 주는 기간

export type BillingCycle = "monthly" | "yearly";
export type MemberStatus = "pending" | "active" | "grace" | "expired" | "canceled" | "suspended";

export type MemberPayment = {
  id: string; kind: "payment" | "refund"; amount: number; method: string; cycle: BillingCycle | null;
  paid_at: string; period_start: string | null; period_end: string | null; memo: string; recorded_at: string;
};

export type MemberRecord = {
  id: string; plan: PaidPlan; cycle: BillingCycle; name: string; email: string; phone: string;
  partner_id: string | null; access_key_hash: string;
  admin_state: "open" | "canceled" | "suspended"; auto_renew: boolean; renewal_requested_at: string | null;
  period_start: string | null; period_end: string | null; payments: MemberPayment[];
  memo: string; created_at: string; updated_at: string;
};

export function memberStoreConfigured() { return isR2TransactionArchiveConfigured(); }
export const hashAccessKey = (key: string) => createHash("sha256").update(key).digest("hex");
export const newAccessKey = () => randomBytes(24).toString("base64url");
const memberKey = (id: string) => `${MEMBER_ROOT}/records/${id}.json.gz`;

export async function getMember(id: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  return getR2JsonObject<MemberRecord | null>(memberKey(id), null);
}
export async function saveMember(record: MemberRecord) {
  record.updated_at = new Date().toISOString();
  await putR2JsonObject(memberKey(record.id), record);
}
export async function listMembers() {
  const keys = await listR2TransactionObjectKeys(`${MEMBER_ROOT}/records/`);
  const rows = await Promise.all(keys.map((key) => getR2JsonObject<MemberRecord | null>(key, null)));
  return rows.filter((row): row is MemberRecord => Boolean(row));
}

/** 기록에서 지금 상태를 계산한다. 저장된 상태값을 믿지 않으므로 만료 처리를 따로 돌릴 필요가 없다. */
export function memberStatus(record: MemberRecord, now = Date.now()): MemberStatus {
  if (record.admin_state === "suspended") return "suspended";
  const end = record.period_end ? Date.parse(record.period_end) : NaN;
  if (record.admin_state === "canceled") return Number.isFinite(end) && end > now ? "active" : "canceled";
  if (!Number.isFinite(end)) return "pending";
  if (end > now) return "active";
  if (end + GRACE_DAYS * 86400000 > now) return "grace";
  return "expired";
}

export function memberFeatures(record: MemberRecord | null, now = Date.now()): FeatureKey[] {
  if (!record) return [];
  const status = memberStatus(record, now);
  return status === "active" || status === "grace" ? planFeatures(record.plan) : [];
}

export function addMonths(iso: string, months: number) {
  const date = new Date(iso);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months);
  const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(day, last));
  return date.toISOString();
}

/** 결제 확인: 남은 기간 뒤에 이어 붙여 연장한다 (만료 후 결제면 결제일부터). */
export function applyPayment(record: MemberRecord, input: { amount: number; method: string; cycle: BillingCycle; paidAt: string; memo: string }) {
  const now = new Date().toISOString();
  const currentEnd = record.period_end && Date.parse(record.period_end) > Date.parse(input.paidAt) ? record.period_end : input.paidAt;
  const periodEnd = addMonths(currentEnd, input.cycle === "yearly" ? 12 : 1);
  const payment: MemberPayment = {
    id: randomBytes(8).toString("hex"), kind: "payment", amount: input.amount, method: input.method, cycle: input.cycle,
    paid_at: input.paidAt, period_start: currentEnd, period_end: periodEnd, memo: input.memo, recorded_at: now,
  };
  record.payments.push(payment);
  record.cycle = input.cycle;
  if (!record.period_start || memberStatus(record) === "expired") record.period_start = currentEnd;
  record.period_end = periodEnd;
  record.renewal_requested_at = null;
  if (record.admin_state === "canceled") record.admin_state = "open";
  return payment;
}

/** 환불: 금액을 기록하고, 요청이 있으면 이용 기간을 지금 끝낸다. */
export function applyRefund(record: MemberRecord, input: { amount: number; method: string; memo: string; endNow: boolean }) {
  const now = new Date().toISOString();
  record.payments.push({ id: randomBytes(8).toString("hex"), kind: "refund", amount: -Math.abs(input.amount), method: input.method, cycle: null,
    paid_at: now, period_start: null, period_end: input.endNow ? now : record.period_end, memo: input.memo, recorded_at: now });
  if (input.endNow) { record.period_end = now; record.admin_state = "canceled"; }
}

export function expectedAmount(plan: PaidPlan, cycle: BillingCycle) {
  return PLAN_PRICES[plan][cycle];
}

export function publicMember(record: MemberRecord, now = Date.now()) {
  const status = memberStatus(record, now);
  const rest: Partial<MemberRecord> = { ...record };
  delete rest.access_key_hash; delete rest.memo;
  return {
    ...(rest as Omit<MemberRecord, "access_key_hash" | "memo">),
    payments: record.payments.map((payment) => { const copy: Partial<MemberPayment> = { ...payment }; delete copy.memo; return copy as Omit<MemberPayment, "memo">; }),
    status,
    features: memberFeatures(record, now),
    days_left: record.period_end ? Math.ceil((Date.parse(record.period_end) - now) / 86400000) : null,
    amount_due: expectedAmount(record.plan, record.cycle),
  };
}

// --- 회원 세션: 서명한 쿠키에 회원 ID만 담고, 권한은 매번 원장에서 다시 계산한다(해지·정지 즉시 반영).
type SecretDocument = { secret: string; created_at: string };
let cachedSecret: string | null = null;
async function tokenSecret() {
  if (process.env.MEMBER_TOKEN_SECRET) return process.env.MEMBER_TOKEN_SECRET;
  if (cachedSecret) return cachedSecret;
  const key = `${MEMBER_ROOT}/token-secret.json.gz`;
  let doc = await getR2JsonObject<SecretDocument | null>(key, null);
  if (!doc) {
    doc = { secret: randomBytes(32).toString("base64url"), created_at: new Date().toISOString() };
    await putR2JsonObject(key, doc);
  }
  cachedSecret = doc.secret;
  return doc.secret;
}
const sign = (payload: string, secret: string) => createHmac("sha256", secret).update(payload).digest("base64url");

/** 서명한 토큰을 만든다. 같은 비밀값으로 회원 세션과 로그인 세션을 함께 쓴다(용도는 kind로 구분). */
export async function createSignedToken(id: string, days: number, kind = "member") {
  const payload = Buffer.from(JSON.stringify({ id, kind, exp: Date.now() + days * 86400000 })).toString("base64url");
  return `${payload}.${sign(payload, await tokenSecret())}`;
}

export async function readSignedToken(token: string | undefined | null, kind = "member") {
  if (!token) return null;
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra) return null;
  const expected = Buffer.from(sign(payload, await tokenSecret()));
  const supplied = Buffer.from(signature);
  if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) return null;
  try {
    const decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { id?: string; kind?: string; exp?: number };
    if ((decoded.kind || "member") !== kind) return null;
    return typeof decoded.id === "string" && typeof decoded.exp === "number" && decoded.exp > Date.now() ? decoded.id : null;
  } catch { return null; }
}

export function createMemberToken(memberId: string) {
  return createSignedToken(memberId, MEMBER_SESSION_DAYS, "member");
}

export function memberIdFromToken(token: string | undefined | null) {
  return readSignedToken(token, "member");
}

export function verifyAccessKey(record: MemberRecord, key: string) {
  const a = Buffer.from(record.access_key_hash), b = Buffer.from(hashAccessKey(key));
  return a.length === b.length && timingSafeEqual(a, b);
}
