import { NextRequest, NextResponse } from "next/server";
import { accountFromRequest, socialConfig, toProfile } from "@/lib/accountStore";

export const dynamic = "force-dynamic";

// 지금 로그인한 계정과, 켜져 있는 간편 로그인 종류를 알려 준다.
export async function GET(request: NextRequest) {
  const account = await accountFromRequest(request);
  return NextResponse.json(
    { user: account ? toProfile(account) : null, providers: { kakao: socialConfig("kakao").ready, naver: socialConfig("naver").ready } },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
