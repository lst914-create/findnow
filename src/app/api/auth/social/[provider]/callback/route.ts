import { NextRequest, NextResponse } from "next/server";
import { accountStoreConfigured, authBaseUrl, OAUTH_COOKIE, safeReturnTo, setSessionCookie, socialConfig, upsertSocialAccount } from "@/lib/accountStore";

export const dynamic = "force-dynamic";

type SocialUser = { providerId: string; email: string; name: string; avatar: string | null; phone: string | null };

async function kakaoUser(code: string, redirectUri: string): Promise<SocialUser> {
  const config = socialConfig("kakao");
  const body = new URLSearchParams({ grant_type: "authorization_code", client_id: config.clientId, redirect_uri: redirectUri, code });
  if (config.clientSecret) body.set("client_secret", config.clientSecret);
  const tokenRes = await fetch("https://kauth.kakao.com/oauth/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded;charset=utf-8" }, body, cache: "no-store" });
  const token = await tokenRes.json() as { access_token?: string; error?: string; error_description?: string };
  // 원인을 찾을 수 있게 시크릿을 보냈는지와 길이만 남긴다 (값은 남기지 않음).
  if (!token.access_token) throw new Error(`kakao token: ${token.error || tokenRes.status} ${token.error_description || ""} (client_id ${config.clientId.length}자, secret ${config.clientSecret ? `${config.clientSecret.length}자` : "없음"})`);
  const meRes = await fetch("https://kapi.kakao.com/v2/user/me", { headers: { Authorization: `Bearer ${token.access_token}` }, cache: "no-store" });
  const me = await meRes.json() as { id?: number; kakao_account?: { email?: string; name?: string; phone_number?: string; profile?: { nickname?: string; profile_image_url?: string } }; properties?: { nickname?: string } };
  if (!me.id) throw new Error(`kakao profile: ${meRes.status}`);
  const account = me.kakao_account || {};
  return {
    providerId: String(me.id),
    email: account.email || "",
    name: account.name || account.profile?.nickname || me.properties?.nickname || "카카오 회원",
    avatar: account.profile?.profile_image_url || null,
    phone: account.phone_number ? account.phone_number.replace(/^\+82\s?/, "0") : null,
  };
}

async function naverUser(code: string, state: string): Promise<SocialUser> {
  const config = socialConfig("naver");
  const url = new URL("https://nid.naver.com/oauth2.0/token");
  url.search = new URLSearchParams({ grant_type: "authorization_code", client_id: config.clientId, client_secret: config.clientSecret, code, state }).toString();
  const tokenRes = await fetch(url, { cache: "no-store" });
  const token = await tokenRes.json() as { access_token?: string; error?: string; error_description?: string };
  if (!token.access_token) throw new Error(`naver token: ${token.error || tokenRes.status} ${token.error_description || ""}`);
  const meRes = await fetch("https://openapi.naver.com/v1/nid/me", { headers: { Authorization: `Bearer ${token.access_token}` }, cache: "no-store" });
  const me = await meRes.json() as { resultcode?: string; response?: { id?: string; email?: string; name?: string; nickname?: string; profile_image?: string; mobile?: string } };
  if (me.resultcode !== "00" || !me.response?.id) throw new Error(`naver profile: ${me.resultcode || meRes.status}`);
  const user = me.response;
  return { providerId: user.id!, email: user.email || "", name: user.name || user.nickname || "네이버 회원", avatar: user.profile_image || null, phone: user.mobile || null };
}

export async function GET(request: NextRequest, context: { params: Promise<{ provider: string }> }) {
  const { provider } = await context.params;
  let saved: { state?: string; provider?: string; returnTo?: string } = {};
  try { saved = JSON.parse(request.cookies.get(OAUTH_COOKIE)?.value || "{}"); } catch { /* 쿠키가 깨졌으면 처음부터 다시 */ }
  const returnTo = safeReturnTo(saved.returnTo);
  const back = (query: string) => {
    const response = NextResponse.redirect(new URL(`${returnTo}${returnTo.includes("?") ? "&" : "?"}${query}`, request.url));
    response.cookies.set({ name: OAUTH_COOKIE, value: "", path: "/api/auth/social", maxAge: 0 });
    return response;
  };

  const params = request.nextUrl.searchParams;
  const code = params.get("code"), state = params.get("state");
  if (params.get("error")) return back("auth_error=canceled"); // 사용자가 동의 화면에서 취소
  if ((provider !== "kakao" && provider !== "naver") || saved.provider !== provider || !code || !state || state !== saved.state) return back("auth_error=state");
  if (!accountStoreConfigured()) return back("auth_error=storage");

  try {
    const redirectUri = `${authBaseUrl(request)}/api/auth/social/${provider}/callback`;
    const user = provider === "kakao" ? await kakaoUser(code, redirectUri) : await naverUser(code, state);
    const { account, created } = await upsertSocialAccount({ acquisition: request.cookies.get("findnow_acq")?.value, provider, ...user });
    const response = back(`auth=${created ? "joined" : "ok"}&via=${provider}`);
    await setSessionCookie(response, account.id);
    return response;
  } catch (error) {
    console.error("[auth] social login failed", provider, error instanceof Error ? error.message : error);
    return back("auth_error=failed");
  }
}
