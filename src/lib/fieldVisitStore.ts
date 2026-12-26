import { createHash } from "node:crypto";
import type { NextRequest } from "next/server";
import { accountFromRequest } from "@/lib/accountStore";
import { deleteR2Object, getR2JsonObject, listR2TransactionObjectKeys, putR2JsonObject } from "@/lib/r2TransactionArchive";
import type { DeskVisit, FieldVisit, MyVisit } from "@/lib/fieldVisitTypes";

/** 임장 요청서 저장소: R2에 한 건씩 둔다. 요청자는 요청할 때 받은 열쇠(브라우저 저장) 또는 로그인 계정으로만 연다. */
const ROOT = "customer-data/field-visits/v1";
const visitKey = (id: string) => `${ROOT}/${id}.json.gz`;
const validId = (id: string) => /^[0-9a-f-]{36}$/.test(id);

export const hashVisitKey = (key: string) => createHash("sha256").update(key).digest("hex");

export async function getFieldVisit(id: string) {
  return validId(id) ? getR2JsonObject<FieldVisit | null>(visitKey(id), null) : null;
}
export async function saveFieldVisit(visit: FieldVisit) {
  visit.updated_at = new Date().toISOString();
  await putR2JsonObject(visitKey(visit.id), visit);
}
/** 요청서를 지운다. 돈을 받은 건은 이름·연락처를 뺀 결제 기록만 따로 남긴다 (전자상거래법 5년 보관). */
export async function deleteFieldVisit(visit: FieldVisit) {
  if (visit.payment?.status === "paid") {
    await putR2JsonObject(`customer-data/field-visit-payments/v1/${visit.payment.order_id}.json.gz`, {
      ...visit.payment, visit_id: visit.id, tier: visit.tier, partner_id: visit.partner_id, partner_name: visit.partner_name,
      visit_status: visit.status, reported_at: visit.report?.submitted_at ?? null, deleted_at: new Date().toISOString(),
    });
  }
  await deleteR2Object(visitKey(visit.id));
}
/** 돈이 걸려 있어 아직 지우면 안 되는 요청서 */
export const visitMoneyPending = (v: FieldVisit) =>
  v.payment?.status === "waiting_deposit" || (v.payment?.status === "paid" && (v.status === "open" || v.status === "accepted" || v.payment.refund === "needed"));

/** 요청자 본인의 요청서(?id=)인지: 요청할 때 받은 열쇠 또는 로그인 계정으로 확인한다. */
export async function ownFieldVisit(request: NextRequest) {
  const visit = await getFieldVisit(request.nextUrl.searchParams.get("id") || "");
  if (!visit) return null;
  const key = request.headers.get("x-visit-key") || "";
  if (key && visit.key_hash === hashVisitKey(key)) return visit;
  const account = await accountFromRequest(request);
  return account && visit.account_id === account.id ? visit : null;
}
export async function listFieldVisits(): Promise<FieldVisit[]> {
  const keys = await listR2TransactionObjectKeys(`${ROOT}/`);
  const rows = await Promise.all(keys.map((key) => getR2JsonObject<FieldVisit | null>(key, null)));
  return rows.filter((row): row is FieldVisit => Boolean(row)).sort((a, b) => b.created_at.localeCompare(a.created_at));
}
export const fieldVisitsOfAccount = async (accountId: string) => (await listFieldVisits()).filter((v) => v.account_id === accountId);
/** 회원 탈퇴: 그 계정으로 남긴 요청서(이름·연락처 포함)를 지운다. */
export async function deleteFieldVisitsOfAccount(accountId: string) {
  const mine = await fieldVisitsOfAccount(accountId);
  await Promise.all(mine.map((v) => deleteFieldVisit(v)));
}

export function myVisit(visit: FieldVisit): MyVisit {
  const { key_hash: _k, account_id: _a, partner_id: _p, payment, ...rest } = visit;
  void _k; void _a; void _p;
  if (!payment) return { ...rest, payment: null };
  const { payment_key: _pk, refund_note: _n, ...open } = payment;
  void _pk; void _n;
  return { ...rest, payment: open };
}
export function deskVisit(visit: FieldVisit, partnerId: string): DeskVisit {
  const { payment: _pay, ...rest } = myVisit(visit);
  void _pay;
  const mine = visit.partner_id === partnerId;
  return { ...rest, mine, name: mine ? visit.name : `${visit.name.slice(0, 1)}**`, contact: mine ? visit.contact : null };
}
