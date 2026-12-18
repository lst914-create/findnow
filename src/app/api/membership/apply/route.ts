import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { PLAN_PRICES, type PaidPlan } from "@/lib/entitlements";
import { createMemberToken, hashAccessKey, MEMBER_COOKIE, MEMBER_SESSION_DAYS, memberStoreConfigured, newAccessKey, publicMember, saveMember, type MemberRecord } from "@/lib/memberStore";
import { getPartnerProfile, hashPartnerSecret } from "@/lib/partnerStore";

// 유료 요금제 신청: 결제 전 '신청' 기록을 만들고 본인 확인용 이용 키를 한 번만 돌려준다.
// 권한은 운영자가 결제를 확인해 기간을 기록한 뒤에만 열린다.
export async function POST(request: NextRequest) {
  if (!memberStoreConfigured()) return NextResponse.json({ error: "회원 저장소가 설정되지 않았습니다." }, { status: 503 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "요청 형식을 확인해 주세요." }, { status: 400 }); }
  const plan = body.plan as PaidPlan;
  const cycle = body.cycle === "monthly" ? "monthly" : body.cycle === "yearly" ? "yearly" : null;
  const text = (key: string, max: number) => typeof body[key] === "string" ? (body[key] as string).trim().slice(0, max) : "";
  const name = text("name", 80), email = text("email", 200), phone = text("phone", 40);
  if (!PLAN_PRICES[plan] || !cycle) return NextResponse.json({ error: "요금제와 결제 주기를 선택해 주세요." }, { status: 400 });
  if (!name || !phone || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ error: "이름, 이메일, 연락처를 확인해 주세요." }, { status: 400 });
  if (body.agreeTerms !== true) return NextResponse.json({ error: "이용약관과 환불 규정에 동의해 주세요." }, { status: 400 });

  // 중개사·로컬 파트너는 파트너 신청(자격 검수)과 연결해야 노출 혜택을 줄 수 있다.
  let partnerId: string | null = null;
  if (plan !== "premium") {
    const id = text("partnerId", 64), secret = text("partnerSecret", 200);
    if (!id || !secret) return NextResponse.json({ error: "먼저 파트너 신청을 하고 받은 파트너 ID와 관리 키를 입력해 주세요." }, { status: 400 });
    const profile = await getPartnerProfile(id).catch(() => null);
    if (!profile || profile.manager_secret_hash !== hashPartnerSecret(secret)) return NextResponse.json({ error: "파트너 ID 또는 관리 키가 맞지 않습니다." }, { status: 401 });
    if (profile.role !== plan) return NextResponse.json({ error: "신청한 파트너 유형과 요금제가 다릅니다." }, { status: 400 });
    partnerId = profile.id;
  }

  const accessKey = newAccessKey();
  const now = new Date().toISOString();
  const record: MemberRecord = {
    id: randomUUID(), plan, cycle, name, email, phone, partner_id: partnerId, access_key_hash: hashAccessKey(accessKey),
    admin_state: "open", auto_renew: true, renewal_requested_at: null, period_start: null, period_end: null, payments: [],
    memo: "", created_at: now, updated_at: now,
  };
  try {
    await saveMember(record);
    const response = NextResponse.json({
      member: publicMember(record), memberId: record.id, accessKey,
      payment: { amount: PLAN_PRICES[plan][cycle], account: process.env.NEXT_PUBLIC_PAYMENT_ACCOUNT || null, depositor: `${name}${record.id.slice(0, 4)}` },
    }, { status: 201 });
    response.cookies.set({ name: MEMBER_COOKIE, value: await createMemberToken(record.id), httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: MEMBER_SESSION_DAYS * 86400 });
    return response;
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "신청을 저장하지 못했습니다." }, { status: 503 });
  }
}
