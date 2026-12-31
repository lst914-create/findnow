// 요청한 브라우저의 멤버십을 찾는다.
// 1) 결제 신청·이용 키로 연결한 멤버십 쿠키, 2) 로그인한 계정에 연결된 멤버십(관리자 무료 부여 등).
// 둘 다 있으면 지금 이용 중인 쪽을 쓴다.
import type { NextRequest } from "next/server";
import { accountFromRequest } from "@/lib/accountStore";
import { getMember, getMemberForAccount, MEMBER_COOKIE, memberIdFromToken, memberStatus, type MemberRecord } from "@/lib/memberStore";

export async function memberForRequest(request: NextRequest): Promise<MemberRecord | null> {
  const cookieId = await memberIdFromToken(request.cookies.get(MEMBER_COOKIE)?.value).catch(() => null);
  const [fromCookie, account] = await Promise.all([
    cookieId ? getMember(cookieId).catch(() => null) : Promise.resolve(null),
    accountFromRequest(request).catch(() => null),
  ]);
  const fromAccount = account ? await getMemberForAccount(account.id).catch(() => null) : null;
  if (fromAccount?.test) return fromAccount; // 테스트 계정은 바꾼 역할을 그대로 보여 준다
  const live = (m: MemberRecord | null) => Boolean(m && ["active", "grace"].includes(memberStatus(m)));
  if (live(fromAccount)) return fromAccount;
  if (live(fromCookie)) return fromCookie;
  return fromCookie || fromAccount;
}

/** 테스트로 올린 매물·쿠폰을 함께 보여 줄 요청인지: 주소에 test=1이 있고, 실제로 테스트 계정으로 로그인했을 때만 */
export async function isTestViewer(request: NextRequest) {
  if (request.nextUrl.searchParams.get("test") !== "1") return false;
  const account = await accountFromRequest(request).catch(() => null);
  return Boolean(account && (await getMemberForAccount(account.id).catch(() => null))?.test);
}

/** 파트너 노출은 멤버십 기간을 따라간다: 이용 중이면 active, 아니면 expired. */
export async function syncPartnerFromMember(record: MemberRecord) {
  if (!record.partner_id) return;
  const { getPartnerProfile, savePartnerProfile } = await import("@/lib/partnerStore");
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
