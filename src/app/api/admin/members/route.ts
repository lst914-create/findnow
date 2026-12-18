import { NextRequest, NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/adminAuth";
import { applyPayment, applyRefund, expectedAmount, getMember, listMembers, memberStatus, memberStoreConfigured, publicMember, saveMember, type MemberRecord } from "@/lib/memberStore";
import { getPartnerProfile, savePartnerProfile } from "@/lib/partnerStore";

/** 파트너 노출은 결제 기간을 따라간다: 이용 중이면 active, 아니면 expired. */
async function syncPartner(record: MemberRecord) {
  if (!record.partner_id) return;
  const profile = await getPartnerProfile(record.partner_id);
  if (!profile) return;
  const status = memberStatus(record);
  const membership = status === "active" || status === "grace" ? "active" : record.period_end ? "expired" : "inactive";
  if (profile.membership_status === membership && profile.membership_expires_at === record.period_end) return;
  profile.membership_status = membership;
  profile.membership_expires_at = record.period_end;
  profile.updated_at = new Date().toISOString();
  await savePartnerProfile(profile);
}

export async function GET(request: NextRequest) {
  if (!await isAdminRequest(request)) return NextResponse.json({ error: "인증이 필요합니다." }, { status: 401 });
  if (!memberStoreConfigured()) return NextResponse.json({ error: "회원 저장소가 설정되지 않았습니다." }, { status: 503 });
  const now = Date.now();
  const members = (await listMembers()).sort((a, b) => b.created_at.localeCompare(a.created_at));
  // 조회할 때 파트너 노출 상태도 기간에 맞춘다 (만료 후 노출 중단).
  await Promise.all(members.map((row) => syncPartner(row).catch(() => undefined)));
  const rows = members.map((row) => ({ ...publicMember(row, now), memo: row.memo, payments: row.payments }));
  const monthStart = new Date(); monthStart.setUTCDate(1); monthStart.setUTCHours(0, 0, 0, 0);
  const summary = {
    pending: rows.filter((r) => r.status === "pending").length,
    active: rows.filter((r) => r.status === "active").length,
    grace: rows.filter((r) => r.status === "grace").length,
    expiringIn7Days: rows.filter((r) => r.status === "active" && (r.days_left ?? 99) <= 7).length,
    renewalRequests: rows.filter((r) => r.renewal_requested_at).length,
    revenueThisMonth: rows.flatMap((r) => r.payments).filter((p) => Date.parse(p.paid_at) >= monthStart.getTime()).reduce((sum, p) => sum + p.amount, 0),
  };
  return NextResponse.json({ members: rows, summary }, { headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(request: NextRequest) {
  if (!await isAdminRequest(request)) return NextResponse.json({ error: "인증이 필요합니다." }, { status: 401 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "요청 형식을 확인해 주세요." }, { status: 400 }); }
  const record = typeof body.id === "string" ? await getMember(body.id) : null;
  if (!record) return NextResponse.json({ error: "회원을 찾을 수 없습니다." }, { status: 404 });
  const memo = typeof body.memo === "string" ? body.memo.trim().slice(0, 500) : "";
  const method = typeof body.method === "string" && body.method.trim() ? body.method.trim().slice(0, 40) : "계좌이체";
  switch (body.action) {
    case "record_payment": {
      const cycle = body.cycle === "monthly" || body.cycle === "yearly" ? body.cycle : record.cycle;
      const amount = Number(body.amount);
      const paidAt = typeof body.paidAt === "string" && !Number.isNaN(Date.parse(body.paidAt)) ? new Date(body.paidAt).toISOString() : new Date().toISOString();
      if (!Number.isFinite(amount) || amount <= 0) return NextResponse.json({ error: "결제 금액을 입력해 주세요." }, { status: 400 });
      const due = expectedAmount(record.plan, cycle);
      if (amount !== due && body.allowAmountMismatch !== true) return NextResponse.json({ error: `요금(${due.toLocaleString()}원)과 금액이 다릅니다. 할인·부분 결제라면 확인란을 체크하세요.` }, { status: 409 });
      applyPayment(record, { amount, method, cycle, paidAt, memo });
      break;
    }
    case "refund": {
      const amount = Number(body.amount);
      if (!Number.isFinite(amount) || amount <= 0) return NextResponse.json({ error: "환불 금액을 입력해 주세요." }, { status: 400 });
      applyRefund(record, { amount, method, memo, endNow: body.endNow === true });
      break;
    }
    case "cancel": record.admin_state = "canceled"; record.auto_renew = false; break; // 남은 기간까지는 이용
    case "suspend": record.admin_state = "suspended"; break;
    case "reopen": record.admin_state = "open"; break;
    case "memo": record.memo = memo; break;
    default: return NextResponse.json({ error: "지원하지 않는 작업입니다." }, { status: 400 });
  }
  if (memo && body.action !== "memo") record.memo = [record.memo, `${new Date().toISOString().slice(0, 10)} ${memo}`].filter(Boolean).join("\n").slice(-2000);
  await saveMember(record);
  await syncPartner(record).catch(() => undefined);
  return NextResponse.json({ member: { ...publicMember(record), memo: record.memo, payments: record.payments } });
}
