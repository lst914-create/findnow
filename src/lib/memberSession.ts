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
  const live = (m: MemberRecord | null) => Boolean(m && ["active", "grace"].includes(memberStatus(m)));
  if (live(fromAccount)) return fromAccount;
  if (live(fromCookie)) return fromCookie;
  return fromCookie || fromAccount;
}
