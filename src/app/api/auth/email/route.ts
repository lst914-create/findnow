import { NextRequest, NextResponse } from "next/server";
import { accountStoreConfigured, createEmailAccount, loginEmailAccount, normalizeEmail, setSessionCookie, toProfile, validEmail } from "@/lib/accountStore";

export const dynamic = "force-dynamic";

// 같은 서버 인스턴스 안에서 이메일·IP별로 실패를 세어 비밀번호 대입을 늦춘다.
const failures = new Map<string, { count: number; until: number }>();
const LIMIT = 8, LOCK_MS = 10 * 60 * 1000;

export async function POST(request: NextRequest) {
  if (!accountStoreConfigured()) return NextResponse.json({ error: "회원 저장소가 준비되지 않았습니다." }, { status: 503 });
  const body = await request.json().catch(() => ({})) as { mode?: string; email?: string; password?: string; name?: string; phone?: string };
  const email = normalizeEmail(String(body.email || ""));
  const password = String(body.password || "");
  if (!validEmail(email)) return NextResponse.json({ error: "이메일 주소를 확인해 주세요." }, { status: 400 });

  const ip = (request.headers.get("x-forwarded-for") || "").split(",")[0].trim();
  const key = `${email}|${ip}`;
  const now = Date.now();
  const fail = failures.get(key);
  if (fail && fail.count >= LIMIT && fail.until > now) return NextResponse.json({ error: "로그인 시도가 많아 10분 뒤에 다시 시도해 주세요." }, { status: 429 });

  if (body.mode === "signup") {
    const name = String(body.name || "").trim().slice(0, 40);
    const phone = String(body.phone || "").replace(/[^0-9-]/g, "").slice(0, 20) || null;
    if (!name) return NextResponse.json({ error: "이름을 입력해 주세요." }, { status: 400 });
    if (password.length < 8 || password.length > 100) return NextResponse.json({ error: "비밀번호는 8자 이상으로 정해 주세요." }, { status: 400 });
    const result = await createEmailAccount({ acquisition: request.cookies.get("findnow_acq")?.value, email, password, name, phone });
    if ("error" in result) return NextResponse.json({ error: result.error }, { status: 409 });
    const response = NextResponse.json({ user: toProfile(result.account), created: true });
    await setSessionCookie(response, result.account.id);
    return response;
  }

  const account = await loginEmailAccount(email, password);
  if (!account) {
    failures.set(key, { count: (fail && fail.until > now ? fail.count : 0) + 1, until: now + LOCK_MS });
    return NextResponse.json({ error: "이메일 또는 비밀번호가 맞지 않습니다." }, { status: 401 });
  }
  failures.delete(key);
  if (account.disabled) return NextResponse.json({ error: "이용이 중지된 계정입니다. 고객센터로 문의해 주세요." }, { status: 403 });
  const response = NextResponse.json({ user: toProfile(account) });
  await setSessionCookie(response, account.id);
  return response;
}
