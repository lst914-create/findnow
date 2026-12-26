import { createHash } from "node:crypto";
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
export async function deleteFieldVisit(id: string) {
  if (validId(id)) await deleteR2Object(visitKey(id));
}
export async function listFieldVisits(): Promise<FieldVisit[]> {
  const keys = await listR2TransactionObjectKeys(`${ROOT}/`);
  const rows = await Promise.all(keys.map((key) => getR2JsonObject<FieldVisit | null>(key, null)));
  return rows.filter((row): row is FieldVisit => Boolean(row)).sort((a, b) => b.created_at.localeCompare(a.created_at));
}
/** 회원 탈퇴: 그 계정으로 남긴 요청서(이름·연락처 포함)를 지운다. */
export async function deleteFieldVisitsOfAccount(accountId: string) {
  const mine = (await listFieldVisits()).filter((v) => v.account_id === accountId);
  await Promise.all(mine.map((v) => deleteFieldVisit(v.id)));
}

export function myVisit(visit: FieldVisit): MyVisit {
  const { key_hash: _k, account_id: _a, partner_id: _p, ...rest } = visit;
  void _k; void _a; void _p;
  return rest;
}
export function deskVisit(visit: FieldVisit, partnerId: string): DeskVisit {
  const { partner_id, ...rest } = myVisit(visit) as MyVisit & { partner_id?: string };
  void partner_id;
  const mine = visit.partner_id === partnerId;
  return { ...rest, mine, name: mine ? visit.name : `${visit.name.slice(0, 1)}**`, contact: mine ? visit.contact : null };
}
