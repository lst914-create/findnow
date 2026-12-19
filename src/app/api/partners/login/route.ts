import { NextRequest, NextResponse } from "next/server";
import { createMemberToken, listMembers, MEMBER_COOKIE, MEMBER_SESSION_DAYS } from "@/lib/memberStore";
import { hashPartnerSecret, listPartnerProfiles, newPartnerSecret, partnerStoreConfigured, savePartnerProfile, verifyPartnerPassword } from "@/lib/partnerStore";

// 같은 접속지에서 15분에 10번까지만 시도할 수 있다 (인스턴스 메모리 기준)
const attempts = new Map<string, number[]>();
function tooMany(key: string) {
  const now = Date.now();
  const recent = (attempts.get(key) || []).filter((t) => now - t < 15 * 60_000);
  recent.push(now);
  attempts.set(key, recent);
  return recent.length > 10;
}

/** 파트너 로그인: 신청 때 쓴 이메일 + 비밀번호 → 이 기기용 열쇠를 새로 발급 */
export async function POST(request: NextRequest) {
  if (!partnerStoreConfigured()) return NextResponse.json({ error: "Cloudflare R2 저장소 설정이 없습니다." }, { status: 503 });
  let body: { email?: unknown; password?: unknown; role?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "요청 형식을 확인해 주세요." }, { status: 400 }); }
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!email || !password) return NextResponse.json({ error: "이메일과 비밀번호를 입력해 주세요." }, { status: 400 });
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (tooMany(ip)) return NextResponse.json({ error: "로그인 시도가 너무 많습니다. 15분 뒤 다시 시도해 주세요." }, { status: 429 });

  const candidates = (await listPartnerProfiles())
    .filter((p) => p.email.trim().toLowerCase() === email && p.status !== "rejected" && (body.role !== "realtor" && body.role !== "business" ? true : p.role === body.role))
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
  const profile = candidates.find((p) => verifyPartnerPassword(p.login_password_hash, password));
  if (!profile) {
    const legacy = candidates.length > 0 && candidates.every((p) => !p.login_password_hash);
    return NextResponse.json({
      error: legacy
        ? "이 신청은 비밀번호를 정하기 전에 접수돼 로그인할 수 없습니다. 아래에서 같은 이메일로 다시 신청하면 예전 신청을 대신해 새로 접수되고, 그때 정한 비밀번호로 로그인할 수 있어요."
        : "이메일 또는 비밀번호가 맞지 않습니다. 반려된 신청이면 새로 신청해 주세요.",
      legacy,
    }, { status: 401 });
  }
  const secret = newPartnerSecret();
  profile.session_secret_hashes = [hashPartnerSecret(secret), ...(profile.session_secret_hashes || [])].slice(0, 10);
  profile.updated_at = new Date().toISOString();
  await savePartnerProfile(profile);
  const response = NextResponse.json({ id: profile.id, secret, role: profile.role, status: profile.status });
  // 이 파트너와 연결된 요금제가 있으면 이 기기에서도 바로 유료 기능이 열리게 회원 연결을 함께 해 준다
  const member = (await listMembers().catch(() => [])).filter((m) => m.partner_id === profile.id).sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  if (member) response.cookies.set({ name: MEMBER_COOKIE, value: await createMemberToken(member.id), httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: MEMBER_SESSION_DAYS * 86400 });
  return response;
}
