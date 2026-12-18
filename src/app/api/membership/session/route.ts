import { NextRequest, NextResponse } from "next/server";
import { createMemberToken, getMember, MEMBER_COOKIE, MEMBER_SESSION_DAYS, memberStoreConfigured, publicMember, verifyAccessKey } from "@/lib/memberStore";

// 회원 ID + 이용 키로 이 브라우저에 멤버십을 연결한다 (다른 기기·브라우저에서 이어 쓰기).
export async function POST(request: NextRequest) {
  if (!memberStoreConfigured()) return NextResponse.json({ error: "회원 저장소가 설정되지 않았습니다." }, { status: 503 });
  let body: { memberId?: unknown; accessKey?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "요청 형식을 확인해 주세요." }, { status: 400 }); }
  const record = typeof body.memberId === "string" ? await getMember(body.memberId.trim()).catch(() => null) : null;
  if (!record || typeof body.accessKey !== "string" || !verifyAccessKey(record, body.accessKey.trim())) {
    return NextResponse.json({ error: "회원 ID 또는 이용 키가 맞지 않습니다." }, { status: 401 });
  }
  const response = NextResponse.json({ member: publicMember(record) });
  response.cookies.set({ name: MEMBER_COOKIE, value: await createMemberToken(record.id), httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: MEMBER_SESSION_DAYS * 86400 });
  return response;
}

export async function DELETE() {
  const response = NextResponse.json({ ok: true });
  response.cookies.set({ name: MEMBER_COOKIE, value: "", path: "/", maxAge: 0 });
  return response;
}
