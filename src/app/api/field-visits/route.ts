import { randomBytes, randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { accountFromRequest } from "@/lib/accountStore";
import { deleteFieldVisit, getFieldVisit, hashVisitKey, listFieldVisits, myVisit, saveFieldVisit } from "@/lib/fieldVisitStore";
import { VISIT_CHECKS, VISIT_KINDS, VISIT_PURPOSES, type FieldVisit, type VisitKind } from "@/lib/fieldVisitTypes";
import { isR2TransactionArchiveConfigured } from "@/lib/r2TransactionArchive";
import { SIDO_LIST } from "@/lib/regionData";

export const dynamic = "force-dynamic";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");
const noStore = { headers: { "Cache-Control": "no-store" } };
const NOT_READY = "지금은 저장소에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.";
const digits = (value: string) => value.replace(/\D/g, "");

const sameOrigin = (request: NextRequest) => {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try { return new URL(origin).host === request.nextUrl.host; } catch { return false; }
};
const recent = new Map<string, number[]>();
function rateLimited(request: NextRequest) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const now = Date.now();
  const hits = (recent.get(ip) || []).filter((at) => now - at < 3600_000);
  hits.push(now);
  recent.set(ip, hits);
  return hits.length > 5;
}

/** 요청자 본인의 요청서인지: 요청할 때 받은 열쇠 또는 로그인 계정으로 확인한다. */
async function ownVisit(request: NextRequest) {
  const visit = await getFieldVisit(request.nextUrl.searchParams.get("id") || "");
  if (!visit) return null;
  const key = request.headers.get("x-visit-key") || "";
  if (key && visit.key_hash === hashVisitKey(key)) return visit;
  const account = await accountFromRequest(request);
  return account && visit.account_id === account.id ? visit : null;
}

/** ?id= 한 건, 없으면 로그인한 계정의 요청 목록 */
export async function GET(request: NextRequest) {
  if (!isR2TransactionArchiveConfigured()) return fail(NOT_READY, 503);
  if (request.nextUrl.searchParams.get("id")) {
    const visit = await ownVisit(request);
    return visit ? NextResponse.json({ visit: myVisit(visit) }, noStore) : fail("요청서를 찾을 수 없습니다.", 404);
  }
  const account = await accountFromRequest(request);
  if (!account) return NextResponse.json({ visits: [] }, noStore);
  const visits = (await listFieldVisits()).filter((v) => v.account_id === account.id).map(myVisit);
  return NextResponse.json({ visits }, noStore);
}

export async function POST(request: NextRequest) {
  if (!isR2TransactionArchiveConfigured()) return fail(NOT_READY, 503);
  if (!sameOrigin(request)) return fail("요청 출처를 확인해 주세요.", 403);
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return fail("요청 형식을 확인해 주세요.", 400);

  const kind = VISIT_KINDS.find((k) => k === body.kind) as VisitKind | undefined;
  const region = text(body.region, 40), target = text(body.target, 120), detail = text(body.detail, 3000);
  const name = text(body.name, 30), contact = text(body.contact, 30);
  if (!kind) return fail("임장할 곳의 종류를 골라 주세요.", 400);
  if (!SIDO_LIST.some((s) => s.code !== "전체" && s.code === region.split(" ")[0])) return fail("지역을 골라 주세요.", 400);
  if (target.length < 2) return fail("단지·구역 이름이나 주소를 적어 주세요.", 400);
  if (detail.length < 10) return fail("확인하고 싶은 내용을 10자 이상 적어 주세요.", 400);
  if (!name) return fail("이름을 적어 주세요.", 400);
  if (!/^0\d{8,10}$/.test(digits(contact))) return fail("연락받을 전화번호를 확인해 주세요.", 400);
  if (body.agree !== true) return fail("맡는 중개사에게 이름과 연락처를 전달하는 데 동의해 주세요.", 400);

  const today = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
  const wish = text(body.wishDate, 10);
  if (wish && (!/^\d{4}-\d{2}-\d{2}$/.test(wish) || wish < today)) return fail("희망 날짜는 오늘 이후로 골라 주세요.", 400);
  if (rateLimited(request)) return fail("짧은 시간에 요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.", 429);
  // 헛걸음을 막기 위해 같은 연락처로는 끝나지 않은 요청을 3건까지만 받는다
  const waiting = (await listFieldVisits()).filter((v) => digits(v.contact) === digits(contact) && (v.status === "open" || v.status === "accepted"));
  if (waiting.length >= 3) return fail("진행 중인 임장 요청이 3건 있어요. 끝나거나 취소한 뒤 다시 요청해 주세요.", 409);

  const key = randomBytes(24).toString("base64url");
  const now = new Date().toISOString();
  const account = await accountFromRequest(request);
  const visit: FieldVisit = {
    id: randomUUID(), key_hash: hashVisitKey(key), account_id: account?.id ?? null,
    kind, region, target,
    apartment_id: kind === "아파트" ? text(body.apartmentId, 120) || null : null,
    renewal_id: kind === "재개발·재건축" ? text(body.renewalId, 120) || null : null,
    purpose: VISIT_PURPOSES.find((p) => p === body.purpose) || "아직 고민 중",
    checks: Array.isArray(body.checks) ? VISIT_CHECKS[kind].filter((c) => (body.checks as unknown[]).includes(c)) : [],
    detail, wish_date: wish || null, name, contact,
    status: "open", partner_id: null, partner_name: null, partner_phone: null, accepted_at: null, report: null,
    created_at: now, updated_at: now,
  };
  await saveFieldVisit(visit);
  return NextResponse.json({ visit: myVisit(visit), key }, { status: 201 });
}

/** 요청자가 취소한다. 중개사가 맡은 뒤에는 기록을 남겨 중개사도 취소를 알 수 있게 한다. */
export async function PATCH(request: NextRequest) {
  if (!sameOrigin(request)) return fail("요청 출처를 확인해 주세요.", 403);
  const visit = await ownVisit(request);
  if (!visit) return fail("요청서를 찾을 수 없습니다.", 404);
  if (visit.status !== "open" && visit.status !== "accepted") return fail("이미 끝난 요청입니다.", 409);
  visit.status = "canceled";
  await saveFieldVisit(visit);
  return NextResponse.json({ visit: myVisit(visit) });
}

/** 끝난 요청서를 이름·연락처·보고서까지 완전히 지운다. */
export async function DELETE(request: NextRequest) {
  if (!sameOrigin(request)) return fail("요청 출처를 확인해 주세요.", 403);
  const visit = await ownVisit(request);
  if (!visit) return fail("요청서를 찾을 수 없습니다.", 404);
  if (visit.status === "accepted") return fail("중개사가 진행 중입니다. 먼저 취소해 주세요.", 409);
  await deleteFieldVisit(visit.id);
  return NextResponse.json({ ok: true });
}
