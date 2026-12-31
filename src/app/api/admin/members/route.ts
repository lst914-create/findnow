import { NextRequest, NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/adminAuth";
import { randomUUID } from "node:crypto";
import { getAccount, listAccounts } from "@/lib/accountStore";
import { PLAN_PRICES, type PaidPlan } from "@/lib/entitlements";
import { applyComplimentary, applyPayment, applyRefund, endMembershipNow, endTestAccount, setTestRole, expectedAmount, getMember, getMemberForAccount, hashAccessKey, linkMemberToAccount, listMembers, memberStatus, memberStoreConfigured, newAccessKey, publicMember, saveMember } from "@/lib/memberStore";
import { getPartnerProfile, listPartnerProfiles, savePartnerProfile } from "@/lib/partnerStore";
import { syncPartnerFromMember } from "@/lib/memberSession";

const GRANT_MONTHS = [1, 3, 6, 12, 24, 120];

const syncPartner = syncPartnerFromMember;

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
  // 무료 권한을 줄 수 있는 가입 계정과, 중개사·로컬 권한에 연결할 파트너 신청 목록
  const linked = new Map(members.filter((m) => m.account_id).map((m) => [m.account_id as string, m]));
  const accounts = (await listAccounts().catch(() => []))
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((a) => {
      const m = linked.get(a.id);
      return {
        id: a.id, name: a.name, email: a.email, provider: a.provider, created_at: a.created_at, last_login_at: a.last_login_at,
        member: m ? { id: m.id, test: Boolean(m.test), plan: m.plan, status: memberStatus(m, now), period_end: m.period_end } : null,
      };
    });
  const partners = (await listPartnerProfiles().catch(() => []))
    .filter((p) => p.status !== "rejected" && !p.is_test)
    .map((p) => ({ id: p.id, role: p.role, display_name: p.display_name, email: p.email, status: p.status }));
  return NextResponse.json({ members: rows, summary, accounts, partners }, { headers: { "Cache-Control": "no-store" } });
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
      const remaining=record.payments.reduce((sum,p)=>sum+p.amount,0);
      if(!Number.isSafeInteger(amount)||amount>remaining)return NextResponse.json({error:"환불 가능 금액을 확인해 주세요."},{status:409});
      applyRefund(record, { amount, method, memo, endNow: body.endNow === true });
      break;
    }
    case "comp": { // 결제 없이 기간만 늘려 준다 (예: 파트너 신청자에게 무료 이용 제공)
      const months = Number(body.months);
      if (!GRANT_MONTHS.includes(months)) return NextResponse.json({ error: "무료 기간을 선택해 주세요." }, { status: 400 });
      applyComplimentary(record, { months, memo: memo || "관리자 무료 부여" });
      break;
    }
    case "end_now": endMembershipNow(record); break; // 무료 부여 회수 등: 지금 바로 이용 종료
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

/**
 * POST /api/admin/members  { action: "grant", accountId, plan, months, partnerId?, memo? }
 * 가입 계정(카카오·네이버·이메일)에 유료 권한을 무료로 준다. 계정에 연결된 멤버십이 있으면 그 기록에
 * 요금제를 바꾸고 기간을 늘리고, 없으면 새로 만들어 계정에 연결한다. 회원은 로그인만 하면 바로 권한이 열린다.
 */
export async function POST(request: NextRequest) {
  if (!await isAdminRequest(request)) return NextResponse.json({ error: "인증이 필요합니다." }, { status: 401 });
  if (!memberStoreConfigured()) return NextResponse.json({ error: "회원 저장소가 설정되지 않았습니다." }, { status: 503 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "요청 형식을 확인해 주세요." }, { status: 400 }); }
  if (body.action !== "grant" && body.action !== "test_on" && body.action !== "test_off") return NextResponse.json({ error: "지원하지 않는 작업입니다." }, { status: 400 });
  const account = typeof body.accountId === "string" ? await getAccount(body.accountId) : null;
  if (!account) return NextResponse.json({ error: "가입 계정을 찾을 수 없습니다." }, { status: 404 });
  if (body.action !== "grant") return setTestAccount(account, body.action === "test_on");
  const plan = body.plan as PaidPlan;
  if (!PLAN_PRICES[plan]) return NextResponse.json({ error: "부여할 권한을 선택해 주세요." }, { status: 400 });
  const months = Number(body.months);
  if (!GRANT_MONTHS.includes(months)) return NextResponse.json({ error: "무료 기간을 선택해 주세요." }, { status: 400 });
  let partnerId: string | null = null;
  if (plan !== "premium" && typeof body.partnerId === "string" && body.partnerId) {
    const partner = await getPartnerProfile(body.partnerId).catch(() => null);
    if (!partner || partner.role !== plan) return NextResponse.json({ error: "연결할 파트너의 유형이 권한과 다릅니다." }, { status: 400 });
    partnerId = partner.id;
  }
  const memo = typeof body.memo === "string" && body.memo.trim() ? body.memo.trim().slice(0, 300) : "관리자 무료 부여";

  let record = await getMemberForAccount(account.id);
  if (record?.test) return NextResponse.json({ error: "테스트 계정입니다. 테스트를 해제한 뒤 권한을 주세요." }, { status: 409 });
  const now = new Date().toISOString();
  if (record && record.plan !== plan) {
    // 다른 권한으로 바꿀 때는 지금부터 새 기간을 센다 (이전 요금제 기간을 이어 쓰지 않는다)
    record.memo = [record.memo, `${now.slice(0, 10)} ${PLAN_PRICES[record.plan].label} → ${PLAN_PRICES[plan].label} 변경 (무료 부여)`].filter(Boolean).join("\n").slice(-2000);
    record.plan = plan;
    record.period_end = null;
    record.period_start = null;
  }
  if (!record) {
    record = {
      id: randomUUID(), plan, cycle: months >= 12 ? "yearly" : "monthly", name: account.name, email: account.email, phone: account.phone || "",
      partner_id: null, access_key_hash: hashAccessKey(newAccessKey()), // 이용 키는 쓰지 않는다 — 계정 로그인으로 연결된다
      admin_state: "open", auto_renew: false, renewal_requested_at: null, period_start: null, period_end: null, payments: [],
      memo: "", created_at: now, updated_at: now,
    };
  }
  if (plan === "premium") record.partner_id = null;
  else if (partnerId) record.partner_id = partnerId;
  applyComplimentary(record, { months, memo });
  record.auto_renew = false;
  await linkMemberToAccount(record, account.id);
  await saveMember(record);
  await syncPartner(record).catch(() => undefined);
  return NextResponse.json({ member: { ...publicMember(record), memo: record.memo, payments: record.payments } }, { status: 201 });
}

/** 가입 계정을 테스트 계정으로 지정하거나 해제한다. 해제하면 원래 멤버십으로 돌아가고 테스트 파트너는 멈춘다. */
async function setTestAccount(account: NonNullable<Awaited<ReturnType<typeof getAccount>>>, on: boolean) {
  let record = await getMemberForAccount(account.id);
  if (on && !record?.test) {
    const now = new Date().toISOString();
    const before = record ? { plan: record.plan, partner_id: record.partner_id, admin_state: record.admin_state, auto_renew: record.auto_renew, period_start: record.period_start, period_end: record.period_end } : null;
    record ??= {
      id: randomUUID(), plan: "premium", cycle: "monthly", name: account.name, email: account.email, phone: account.phone || "",
      partner_id: null, access_key_hash: hashAccessKey(newAccessKey()), admin_state: "open", auto_renew: false, renewal_requested_at: null,
      period_start: null, period_end: null, payments: [], memo: "", created_at: now, updated_at: now,
    };
    record.test = { partners: {}, before };
    setTestRole(record, "premium");
    await linkMemberToAccount(record, account.id);
    await saveMember(record);
  } else if (!on && record?.test) {
    for (const id of Object.values(record.test.partners)) {
      const partner = await getPartnerProfile(id).catch(() => null);
      if (partner?.is_test) await savePartnerProfile({ ...partner, status: "suspended", updated_at: new Date().toISOString() });
    }
    endTestAccount(record);
    await saveMember(record);
    await syncPartner(record).catch(() => undefined);
  }
  return NextResponse.json({ test: on });
}
