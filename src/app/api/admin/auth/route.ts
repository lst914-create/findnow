import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";

const ADMIN_ID = process.env.ADMIN_ID || "admin";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "findnow2026!";
const ADMIN_SECRET = process.env.ADMIN_JWT_SECRET || "findnow-secret-admin-key-2026-secure";
const COOKIE_NAME = "findnow_admin_token";

function createToken(adminId: string): string {
  const expiresAt = Date.now() + 1000 * 60 * 60 * 24; // 24시간
  const payload = `${adminId}:${expiresAt}`;
  const signature = crypto.createHmac("sha256", ADMIN_SECRET).update(payload).digest("hex");
  return Buffer.from(`${payload}:${signature}`).toString("base64");
}

function verifyToken(token: string): boolean {
  try {
    const decoded = Buffer.from(token, "base64").toString("utf-8");
    const [adminId, expiresAtStr, signature] = decoded.split(":");
    if (!adminId || !expiresAtStr || !signature) return false;
    if (adminId !== ADMIN_ID) return false;
    const expiresAt = parseInt(expiresAtStr, 10);
    if (Date.now() > expiresAt) return false;

    const expectedSig = crypto
      .createHmac("sha256", ADMIN_SECRET)
      .update(`${adminId}:${expiresAtStr}`)
      .digest("hex");
    return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expectedSig));
  } catch {
    return false;
  }
}

/**
 * GET: 관리자 로그인 상태 확인
 */
export async function GET(req: NextRequest) {
  const token = req.cookies.get(COOKIE_NAME)?.value;
  if (!token || !verifyToken(token)) {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }
  return NextResponse.json({
    authenticated: true,
    adminId: ADMIN_ID,
  });
}

/**
 * POST: 관리자 로그인
 */
export async function POST(req: NextRequest) {
  try {
    const { id, password } = await req.json();

    if (id !== ADMIN_ID || password !== ADMIN_PASSWORD) {
      return NextResponse.json(
        { error: "아이디 또는 비밀번호가 일치하지 않습니다." },
        { status: 401 }
      );
    }

    const token = createToken(id);
    const response = NextResponse.json({
      success: true,
      message: "관리자 인증 성공",
      adminId: id,
    });

    response.cookies.set({
      name: COOKIE_NAME,
      value: token,
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24, // 24시간
    });

    return response;
  } catch {
    return NextResponse.json({ error: "잘못된 요청입니다." }, { status: 400 });
  }
}

/**
 * DELETE: 관리자 로그아웃
 */
export async function DELETE() {
  const response = NextResponse.json({
    success: true,
    message: "로그아웃되었습니다.",
  });
  response.cookies.delete(COOKIE_NAME);
  return response;
}
