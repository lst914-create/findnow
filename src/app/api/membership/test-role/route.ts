import { NextRequest, NextResponse } from "next/server";
import { accountFromRequest } from "@/lib/accountStore";
import { getMemberForAccount, publicMember, saveMember, setTestRole } from "@/lib/memberStore";
import { syncPartnerFromMember } from "@/lib/memberSession";

const ROLES = ["general", "premium", "realtor", "business"] as const;

/** 테스트 계정(관리자가 지정)만: 일반·유료·공인중개사·소상공인으로 역할을 바꾼다. */
export async function POST(request: NextRequest) {
  const account = await accountFromRequest(request).catch(() => null);
  const member = account ? await getMemberForAccount(account.id).catch(() => null) : null;
  if (!member?.test) return NextResponse.json({ error: "테스트 계정만 쓸 수 있습니다." }, { status: 403 });
  const body = (await request.json().catch(() => null)) as { role?: unknown } | null;
  const role = ROLES.find((r) => r === body?.role);
  if (!role) return NextResponse.json({ error: "역할을 선택해 주세요." }, { status: 400 });
  setTestRole(member, role);
  await saveMember(member);
  await syncPartnerFromMember(member).catch(() => undefined);
  return NextResponse.json({ member: publicMember(member) }, { headers: { "Cache-Control": "private, no-store" } });
}
