import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { PLAN_PRICES, type PaidPlan } from "@/lib/entitlements";
import { accountFromRequest } from "@/lib/accountStore";
import { createMemberToken, getMember, getMemberForAccount, hashAccessKey, linkMemberToAccount, MEMBER_COOKIE, MEMBER_SESSION_DAYS, memberIdFromToken, memberStoreConfigured, memberStatus, newAccessKey, publicMember, saveMember, type MemberRecord } from "@/lib/memberStore";
import { buildPartnerApplication, duplicatePartnerMessage, findDuplicatePartner, getPartnerProfile, listPartnerProfiles, partnerSecretMatches, claimLegacyPartners, savePartnerProfile, verifyPartnerPassword, type PartnerProfile } from "@/lib/partnerStore";
import { tossTakesRealMoney } from "@/lib/tossPayments";

// 유료 요금제 신청: 결제 전 '신청' 기록을 만들고 로그인한 찾아줘 계정에 연결한다 (회원 ID·이용 키는 쓰지 않는다).
// 권한은 운영자가 결제를 확인해 기간을 기록한 뒤에만 열린다.
// 중개사·로컬 파트너 요금제는 파트너 신청(자격 검수)도 이 요청 하나로 함께 접수한다.
export async function POST(request: NextRequest) {
  if (!memberStoreConfigured()) return NextResponse.json({ error: "회원 저장소가 설정되지 않았습니다." }, { status: 503 });
  // 결제를 받을 수 없을 때는 결제 안내를 기다리게 하는 신청도 받지 않는다
  if (!tossTakesRealMoney()) return NextResponse.json({ error: "지금은 새 유료 멤버십 신청을 받지 않고 있어요." }, { status: 503 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "요청 형식을 확인해 주세요." }, { status: 400 }); }
  const plan = body.plan as PaidPlan;
  const cycle = body.cycle === "monthly" ? "monthly" : body.cycle === "yearly" ? "yearly" : null;
  const text = (key: string, max: number) => typeof body[key] === "string" ? (body[key] as string).trim().slice(0, max) : "";
  // 이미 유료 회원(예: 프리미엄)인 브라우저에서 파트너 요금제로 바꾸는 경우 — 기존 정보를 이어받는다
  const currentId = await memberIdFromToken(request.cookies.get(MEMBER_COOKIE)?.value).catch(() => null);
  const current = currentId ? await getMember(currentId).catch(() => null) : null;
  const partnerForm = body.partner && typeof body.partner === "object" ? body.partner as Record<string, unknown> : null;
  const name = text("name", 80) || (partnerForm && typeof partnerForm.ownerName === "string" ? partnerForm.ownerName.trim().slice(0, 80) : "") || current?.name || "";
  const email = text("email", 200) || (partnerForm && typeof partnerForm.email === "string" ? partnerForm.email.trim().slice(0, 200) : "") || current?.email || "";
  const phone = text("phone", 40) || (partnerForm && typeof partnerForm.phone === "string" ? partnerForm.phone.trim().slice(0, 40) : "") || current?.phone || "";
  if (!PLAN_PRICES[plan] || !cycle) return NextResponse.json({ error: "요금제와 결제 주기를 선택해 주세요." }, { status: 400 });
  // 파트너 신청서가 함께 오면 그쪽(담당자명·업무 이메일·연락처)에서 검사한다
  if (!(plan !== "premium" && partnerForm) && (!name || !phone || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) return NextResponse.json({ error: "이름, 이메일, 연락처를 확인해 주세요." }, { status: 400 });
  if (body.agreeTerms !== true) return NextResponse.json({ error: "이용약관과 환불 규정에 동의해 주세요." }, { status: 400 });
  // 멤버십은 계정에 붙는다: 로그인하지 않은 신청은 받지 않는다
  const account = await accountFromRequest(request).catch(() => null);
  if (!account) return NextResponse.json({ error: "로그인 후 신청해 주세요.", needLogin: true }, { status: 401 });

  // 중개사·로컬 파트너는 파트너 신청(자격 검수)과 연결해야 노출 혜택을 줄 수 있다.
  let partnerId: string | null = null;
  let newPartner: { profile: PartnerProfile; secret: string } | null = null;
  if (plan !== "premium" && partnerForm) {
    // 처음 파트너가 되는 경우: 파트너 신청서를 함께 받아 검수 대기로 접수
    const built = buildPartnerApplication(partnerForm, plan);
    if ("error" in built) return NextResponse.json({ error: built.error }, { status: 400 });
    const existing = findDuplicatePartner(await listPartnerProfiles(), built.profile);
    if (existing) return NextResponse.json({ error: duplicatePartnerMessage(existing), duplicate: true }, { status: 409 });
    newPartner = built;
    partnerId = built.profile.id;
  } else if (plan !== "premium") {
    // 이미 파트너인 경우: 파트너 로그인 이메일·비밀번호(권장) 또는 예전 방식의 파트너 ID·관리 키
    const partnerEmail = text("partnerEmail", 200).toLowerCase(), partnerPassword = typeof body.partnerPassword === "string" ? body.partnerPassword : "";
    const id = text("partnerId", 64), secret = text("partnerSecret", 200);
    let profile = null;
    if (partnerEmail && partnerPassword) {
      profile = (await listPartnerProfiles()).find((p) => p.email.trim().toLowerCase() === partnerEmail && p.role === plan && p.status !== "rejected" && verifyPartnerPassword(p.login_password_hash, partnerPassword)) ?? null;
      if (!profile) return NextResponse.json({ error: "파트너 센터 로그인 이메일 또는 비밀번호가 맞지 않습니다." }, { status: 401 });
    } else if (id && secret) {
      const found = await getPartnerProfile(id).catch(() => null);
      if (!found || !partnerSecretMatches(found, secret)) return NextResponse.json({ error: "파트너 ID 또는 관리 키가 맞지 않습니다." }, { status: 401 });
      profile = found;
    } else {
      return NextResponse.json({ error: "파트너 센터에 로그인할 때 쓰는 이메일과 비밀번호를 입력해 주세요." }, { status: 400 });
    }
    if (profile.role !== plan) return NextResponse.json({ error: "신청한 파트너 유형과 요금제가 다릅니다." }, { status: 400 });
    partnerId = profile.id;
  }

  const accessKey = newAccessKey();
  const now = new Date().toISOString();
  const record: MemberRecord = {
    id: randomUUID(), plan, cycle, name, email, phone, partner_id: partnerId, access_key_hash: hashAccessKey(accessKey),
    admin_state: "open", auto_renew: true, renewal_requested_at: null, period_start: null, period_end: null, payments: [],
    memo: current && current.plan !== plan ? `${current.plan === "premium" ? "프리미엄" : current.plan} 회원(${current.id.slice(0, 8)}, ${memberStatus(current)})에서 전환 신청` : "",
    created_at: now, updated_at: now,
  };
  try {
    if (newPartner) await savePartnerProfile(newPartner.profile);
    // 계정에 연결한다 (이미 이용 중인 멤버십이 연결돼 있으면 그대로 두고, 이 신청은 이 브라우저 쿠키와 결제로 이어진다)
    const linked = await getMemberForAccount(account.id).catch(() => null);
    if (!linked || !["active", "grace"].includes(memberStatus(linked))) await linkMemberToAccount(record, account.id);
    await saveMember(record);
    if (newPartner) await claimLegacyPartners(newPartner.profile).catch(() => undefined);
    const response = NextResponse.json({
      member: publicMember(record),
      partner: newPartner ? { id: newPartner.profile.id, secret: newPartner.secret, email: newPartner.profile.email } : partnerId ? { id: partnerId } : null,
      payment: { amount: PLAN_PRICES[plan][cycle], account: process.env.NEXT_PUBLIC_PAYMENT_ACCOUNT || null, depositor: `${name}${record.id.slice(0, 4)}` },
    }, { status: 201 });
    response.cookies.set({ name: MEMBER_COOKIE, value: await createMemberToken(record.id), httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: MEMBER_SESSION_DAYS * 86400 });
    return response;
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "신청을 저장하지 못했습니다." }, { status: 503 });
  }
}
