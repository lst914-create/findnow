import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { accountFromRequest } from "@/lib/accountStore";
import { getMemberForAccount, memberStatus, saveMember } from "@/lib/memberStore";
import { syncPartnerFromMember } from "@/lib/memberSession";
import {
  buildPartnerApplication, duplicatePartnerMessage, findDuplicatePartner, getPartnerProfile, hashPartnerSecret,
  listPartnerProfiles, newPartnerSecret, partnerStoreConfigured, claimLegacyPartners, savePartnerProfile,
} from "@/lib/partnerStore";

/**
 * POST /api/partners/account
 * 카카오·네이버·이메일로 로그인한 계정에 공인중개사·학원/식당 멤버십(관리자 무료 부여 포함)이 있으면
 * 파트너 이메일·비밀번호 없이 파트너 센터에 들어온다.
 *  - { action: "connect", role }  연결된 파트너가 있으면 이 기기용 열쇠를 발급, 없으면 needsProfile
 *  - { action: "register", role, partner: {...} }  사무소·사업장 정보만 받아 파트너를 만들고 멤버십에 연결 (결제 단계 없음)
 */
const noStore = { "Cache-Control": "private, no-store" };

export async function POST(request: NextRequest) {
  if (!partnerStoreConfigured()) return NextResponse.json({ error: "저장소 설정이 없습니다." }, { status: 503 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "요청 형식을 확인해 주세요." }, { status: 400 }); }
  const role = body.role === "realtor" || body.role === "business" ? body.role : null;
  if (!role) return NextResponse.json({ error: "파트너 유형을 확인해 주세요." }, { status: 400 });

  const account = await accountFromRequest(request).catch(() => null);
  if (!account) return NextResponse.json({ connected: false, reason: "login" }, { headers: noStore });
  const member = await getMemberForAccount(account.id).catch(() => null);
  const status = member ? memberStatus(member) : null;
  if (!member || member.plan !== role || (status !== "active" && status !== "grace")) {
    return NextResponse.json({ connected: false, reason: "no_membership" }, { headers: noStore });
  }
  const membership = { plan: member.plan, period_end: member.period_end, status };

  // 이미 연결된 파트너: 이 기기용 열쇠를 새로 발급해 바로 로그인
  const linked = member.partner_id ? await getPartnerProfile(member.partner_id).catch(() => null) : null;
  if (linked && linked.status !== "rejected") {
    const secret = newPartnerSecret();
    linked.session_secret_hashes = [hashPartnerSecret(secret), ...(linked.session_secret_hashes || [])].slice(0, 10);
    linked.updated_at = new Date().toISOString();
    await savePartnerProfile(linked);
    await syncPartnerFromMember(member).catch(() => undefined);
    return NextResponse.json({ connected: true, id: linked.id, secret, membership }, { headers: noStore });
  }

  if (body.action !== "register") return NextResponse.json({ connected: false, reason: "needs_profile", test: Boolean(member.test), membership, account: { name: account.name, email: account.email } }, { headers: noStore });

  // 사무소·사업장 정보 등록: 파트너 로그인 비밀번호는 쓰지 않으므로(계정 로그인으로 들어옴) 임의 값으로 채운다
  const form = body.partner && typeof body.partner === "object" ? { ...(body.partner as Record<string, unknown>) } : {};
  form.password = `Acc${randomBytes(18).toString("base64url")}9`;
  form.publicContact = true;
  const built = buildPartnerApplication(form, role);
  if ("error" in built) return NextResponse.json({ error: built.error }, { status: 400 });
  if (member.test) built.profile.is_test = true;
  const duplicate = member.test ? null : findDuplicatePartner(await listPartnerProfiles(), built.profile);
  if (duplicate) return NextResponse.json({ error: duplicatePartnerMessage(duplicate), duplicate: true }, { status: 409 });
  const secret = newPartnerSecret();
  built.profile.session_secret_hashes = [hashPartnerSecret(secret)];
  await savePartnerProfile(built.profile);
  if (member.test) member.test.partners[role] = built.profile.id;
  else await claimLegacyPartners(built.profile).catch(() => undefined);
  member.partner_id = built.profile.id;
  member.memo = [member.memo, `${new Date().toISOString().slice(0, 10)} 계정 로그인으로 파트너 정보 등록 (${built.profile.display_name})`].filter(Boolean).join("\n").slice(-2000);
  await saveMember(member);
  await syncPartnerFromMember(member).catch(() => undefined);
  return NextResponse.json({ connected: true, id: built.profile.id, secret, membership, created: true }, { status: 201, headers: noStore });
}
