import { NextRequest, NextResponse } from "next/server";
import {
  ADMIN_COOKIE_NAME,
  ADMIN_SESSION_MAX_AGE_SECONDS,
  adminCredentialsConfigured,
  createAdminToken,
  getConfiguredAdminId,
  isAdminRequest,
  verifyAdminCredentials,
} from "@/lib/adminAuth";

export async function GET(request: NextRequest) {
  if (!await isAdminRequest(request)) {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }
  return NextResponse.json({ authenticated: true, adminId: await getConfiguredAdminId() });
}

export async function POST(request: NextRequest) {
  if (!await adminCredentialsConfigured()) {
    return NextResponse.json({ error: "Cloudflare R2의 관리자 인증 정보가 준비되지 않았습니다." }, { status: 503 });
  }
  try {
    const body = await request.json();
    if (typeof body?.id !== "string" || typeof body?.password !== "string" || !await verifyAdminCredentials(body.id, body.password)) {
      return NextResponse.json({ error: "아이디 또는 비밀번호가 일치하지 않습니다." }, { status: 401 });
    }
    const response = NextResponse.json({ success: true, adminId: body.id });
    response.cookies.set({
      name: ADMIN_COOKIE_NAME,
      value: await createAdminToken(body.id),
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      path: "/",
      maxAge: ADMIN_SESSION_MAX_AGE_SECONDS,
    });
    return response;
  } catch {
    return NextResponse.json({ error: "잘못된 요청입니다." }, { status: 400 });
  }
}

export async function DELETE() {
  const response = NextResponse.json({ success: true });
  response.cookies.set({ name: ADMIN_COOKIE_NAME, value: "", httpOnly: true, sameSite: "strict", path: "/", maxAge: 0 });
  return response;
}
