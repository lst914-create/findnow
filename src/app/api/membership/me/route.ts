import { NextRequest, NextResponse } from "next/server";
import { memberStoreConfigured, publicMember, saveMember } from "@/lib/memberStore";
import { memberForRequest } from "@/lib/memberSession";

const noStore = { "Cache-Control": "private, no-store" };

// 이 브라우저(멤버십 쿠키 또는 로그인 계정)에 연결된 멤버십과 지금 열려 있는 기능 목록. 권한 판단의 유일한 근거.
export async function GET(request: NextRequest) {
  if (!memberStoreConfigured()) return NextResponse.json({ member: null, features: [] }, { headers: noStore });
  const record = await memberForRequest(request).catch(() => null);
  if (!record) return NextResponse.json({ member: null, features: [] }, { headers: noStore });
  const member = publicMember(record);
  return NextResponse.json({ member, features: member.features }, { headers: noStore });
}

// 회원이 직접 할 수 있는 일: 연장 요청, 자동 연장 해지 요청.
export async function PATCH(request: NextRequest) {
  const record = await memberForRequest(request).catch(() => null);
  if (!record) return NextResponse.json({ error: "연결된 멤버십이 없습니다." }, { status: 401 });
  let body: { action?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "요청 형식을 확인해 주세요." }, { status: 400 }); }
  if (body.action === "request_renewal") record.renewal_requested_at = new Date().toISOString();
  else if (body.action === "cancel_auto_renew") record.auto_renew = false;
  else if (body.action === "resume_auto_renew") record.auto_renew = true;
  else return NextResponse.json({ error: "지원하지 않는 요청입니다." }, { status: 400 });
  await saveMember(record);
  return NextResponse.json({ member: publicMember(record) }, { headers: noStore });
}
