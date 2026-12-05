import { NextRequest, NextResponse } from "next/server";
import {
  ADMIN_COOKIE_NAME,
  ADMIN_SESSION_MAX_AGE_SECONDS,
  adminCredentialsConfigured,
  createAdminToken,
  isAdminRequest,
} from "@/lib/adminAuth";

export async function GET(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }
  return NextResponse.json({ authenticated: true, adminId: process.env.ADMIN_ID });
}

export async function POST(request: NextRequest) {
  if (!adminCredentialsConfigured()) {
    return NextResponse.json({ error: "관리자 계정 설정이 완료되지 않았습니다." }, { status: 503 });
  }
  try {
    const body = await request.json();
    if (body?.id !== process.env.ADMIN_ID || body?.password !== process.env.ADMIN_PASSWORD) {
      return NextResponse.json({ error: "아이디 또는 비밀번호가 일치하지 않습니다." }, { status: 401 });
    }
    const response = NextResponse.json({ success: true, adminId: process.env.ADMIN_ID });
    response.cookies.set({
      name: ADMIN_COOKIE_NAME,
      value: createAdminToken(process.env.ADMIN_ID!),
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
