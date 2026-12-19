import { NextRequest, NextResponse } from "next/server";
import { accountFromRequest, socialConfig, toProfile } from "@/lib/accountStore";
import { getMemberForAccount, memberStatus } from "@/lib/memberStore";

export const dynamic = "force-dynamic";

// 지금 로그인한 계정과, 켜져 있는 간편 로그인 종류를 알려 준다.
export async function GET(request: NextRequest) {
  const account = await accountFromRequest(request);
  // 계정에 연결된 멤버십이 이용 중이면 그 등급을 보여 준다 (관리자 무료 부여 포함)
  const member = account ? await getMemberForAccount(account.id).catch(() => null) : null;
  const role = member && ["active", "grace"].includes(memberStatus(member)) ? member.plan : "general";
  return NextResponse.json(
    { user: account ? toProfile(account, role) : null, providers: { kakao: socialConfig("kakao").ready, naver: socialConfig("naver").ready } },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
