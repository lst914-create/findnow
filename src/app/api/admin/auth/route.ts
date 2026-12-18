import { NextRequest, NextResponse } from "next/server";
import {
  ADMIN_COOKIE_NAME,
  ADMIN_ID_RULE,
  ADMIN_SESSION_MAX_AGE_SECONDS,
  adminCredentialsConfigured,
  adminLockedUntil,
  adminLoginHistory,
  adminPasswordProblem,
  changeAdminCredentials,
  createAdminToken,
  getConfiguredAdminId,
  isAdminRequest,
  recordAdminLogin,
  verifyAdminCredentials,
} from "@/lib/adminAuth";

export const dynamic = "force-dynamic";

function sessionCookie(response: NextResponse, value: string, maxAge: number) {
  response.cookies.set({
    name: ADMIN_COOKIE_NAME, value, httpOnly: true, secure: process.env.NODE_ENV === "production",
    sameSite: "strict", path: "/", maxAge,
  });
}

/** 로그인 여부. ?history=1 이면 최근 로그인 이력도 돌려준다. */
export async function GET(request: NextRequest) {
  if (!await isAdminRequest(request)) {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }
  const withHistory = request.nextUrl.searchParams.get("history") === "1";
  return NextResponse.json(
    { authenticated: true, adminId: await getConfiguredAdminId(), history: withHistory ? await adminLoginHistory() : undefined },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: NextRequest) {
  if (!await adminCredentialsConfigured()) {
    return NextResponse.json({ error: "Cloudflare R2의 관리자 인증 정보가 준비되지 않았습니다." }, { status: 503 });
  }
  const locked = await adminLockedUntil(request);
  if (locked) {
    const minutes = Math.max(1, Math.ceil((locked - Date.now()) / 60000));
    return NextResponse.json({ error: `로그인 실패가 반복되어 잠겼습니다. ${minutes}분 뒤에 다시 시도해 주세요.` }, { status: 429 });
  }
  try {
    const body = await request.json();
    const id = typeof body?.id === "string" ? body.id.trim() : "";
    if (!id || typeof body?.password !== "string" || !await verifyAdminCredentials(id, body.password)) {
      await recordAdminLogin(request, id || "(빈 아이디)", false, "아이디 또는 비밀번호 불일치");
      return NextResponse.json({ error: "아이디 또는 비밀번호가 일치하지 않습니다." }, { status: 401 });
    }
    await recordAdminLogin(request, id, true);
    const response = NextResponse.json({ success: true, adminId: id });
    sessionCookie(response, await createAdminToken(id), ADMIN_SESSION_MAX_AGE_SECONDS);
    return response;
  } catch {
    return NextResponse.json({ error: "잘못된 요청입니다." }, { status: 400 });
  }
}

/** 관리자 아이디·비밀번호 변경. 현재 비밀번호를 다시 확인하고, 바꾸면 다른 기기의 관리자 세션은 끊긴다. */
export async function PUT(request: NextRequest) {
  if (!await isAdminRequest(request)) return NextResponse.json({ error: "인증이 필요합니다." }, { status: 401 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "잘못된 요청입니다." }, { status: 400 }); }
  const currentId = await getConfiguredAdminId();
  const currentPassword = typeof body.currentPassword === "string" ? body.currentPassword : "";
  if (!currentId || !await verifyAdminCredentials(currentId, currentPassword)) {
    await recordAdminLogin(request, currentId || "", false, "계정 변경 중 현재 비밀번호 불일치");
    return NextResponse.json({ error: "현재 비밀번호가 맞지 않습니다." }, { status: 403 });
  }
  const newId = typeof body.newId === "string" && body.newId.trim() ? body.newId.trim() : currentId;
  const newPassword = typeof body.newPassword === "string" && body.newPassword ? body.newPassword : currentPassword;
  if (!ADMIN_ID_RULE.test(newId)) return NextResponse.json({ error: "아이디는 영문·숫자·_.- 4~32자로 정해 주세요." }, { status: 400 });
  if (newPassword !== currentPassword || newId !== currentId) {
    const problem = adminPasswordProblem(newPassword, newId);
    if (problem) return NextResponse.json({ error: problem }, { status: 400 });
  } else {
    return NextResponse.json({ error: "바뀐 내용이 없습니다." }, { status: 400 });
  }
  if (typeof body.confirmPassword === "string" && body.newPassword && body.confirmPassword !== body.newPassword) {
    return NextResponse.json({ error: "새 비밀번호 확인이 일치하지 않습니다." }, { status: 400 });
  }
  await changeAdminCredentials(newId, newPassword);
  await recordAdminLogin(request, newId, true, newId !== currentId ? `아이디 변경 (${currentId} → ${newId})` : "비밀번호 변경");
  const response = NextResponse.json({ success: true, adminId: newId });
  sessionCookie(response, await createAdminToken(newId), ADMIN_SESSION_MAX_AGE_SECONDS);
  return response;
}

export async function DELETE() {
  const response = NextResponse.json({ success: true });
  sessionCookie(response, "", 0);
  return response;
}
