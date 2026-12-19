import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { authBaseUrl, OAUTH_COOKIE, safeReturnTo, socialConfig } from "@/lib/accountStore";

export const dynamic = "force-dynamic";

// 카카오·네이버 로그인 시작: state를 쿠키에 담고 각 회사 로그인 화면으로 보낸다.
export async function GET(request: NextRequest, context: { params: Promise<{ provider: string }> }) {
  const { provider } = await context.params;
  const returnTo = safeReturnTo(request.nextUrl.searchParams.get("returnTo"));
  if (provider !== "kakao" && provider !== "naver") return NextResponse.redirect(new URL(`${returnTo}${returnTo.includes("?") ? "&" : "?"}auth_error=provider`, request.url));
  const config = socialConfig(provider);
  if (!config.ready) return NextResponse.redirect(new URL(`${returnTo}${returnTo.includes("?") ? "&" : "?"}auth_error=${provider}_not_ready`, request.url));

  const state = randomBytes(16).toString("base64url");
  const redirectUri = `${authBaseUrl(request)}/api/auth/social/${provider}/callback`;
  const target = provider === "kakao"
    ? new URL("https://kauth.kakao.com/oauth/authorize")
    : new URL("https://nid.naver.com/oauth2.0/authorize");
  target.searchParams.set("response_type", "code");
  target.searchParams.set("client_id", config.clientId);
  target.searchParams.set("redirect_uri", redirectUri);
  target.searchParams.set("state", state);

  const response = NextResponse.redirect(target);
  response.cookies.set({
    name: OAUTH_COOKIE, value: JSON.stringify({ state, provider, returnTo }),
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/api/auth/social", maxAge: 600,
  });
  return response;
}
