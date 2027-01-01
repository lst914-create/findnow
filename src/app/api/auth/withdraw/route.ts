import { NextRequest, NextResponse } from "next/server";
import { accountFromRequest, clearSessionCookie, verifyAccountPassword, withdrawAccount } from "@/lib/accountStore";
import { deleteFieldVisitsOfAccount, fieldVisitsOfAccount, visitMoneyPending } from "@/lib/fieldVisitStore";
import { deleteAccountInquiries } from "@/lib/inquiryStore";
import { deleteAccountPush } from "@/lib/watchPush";
import { deleteAccountWatchlist } from "@/lib/watchlistServer";
import { MEMBER_COOKIE, memberStatus, unlinkMemberFromAccount } from "@/lib/memberStore";

export const dynamic = "force-dynamic";

const REASONS = ["자주 이용하지 않아요", "원하는 정보가 부족해요", "다른 서비스를 이용해요", "개인정보가 걱정돼요", "기타"];
const CONFIRM_TEXT = "탈퇴합니다";

// 같은 서버 인스턴스 안에서 계정별로 비밀번호 실패를 세어 대입을 늦춘다.
const failures = new Map<string, { count: number; until: number }>();
const LIMIT = 5, LOCK_MS = 10 * 60 * 1000;

/**
 * POST /api/auth/withdraw — 로그인한 계정을 탈퇴 처리한다.
 * 이메일 계정은 비밀번호, 카카오·네이버 계정은 확인 문구("탈퇴합니다")로 본인 의사를 확인한다.
 */
export async function POST(request: NextRequest) {
  const account = await accountFromRequest(request);
  if (!account) return NextResponse.json({ error: "로그인이 필요합니다. 다시 로그인한 뒤 시도해 주세요." }, { status: 401 });

  const body = (await request.json().catch(() => ({}))) as { password?: string; confirm?: string; reason?: string };
  const now = Date.now();
  const fail = failures.get(account.id);
  if (fail && fail.count >= LIMIT && fail.until > now) {
    return NextResponse.json({ error: "비밀번호를 여러 번 틀려 10분 뒤에 다시 시도해 주세요." }, { status: 429 });
  }

  if (account.provider === "email") {
    const ok = await verifyAccountPassword(account, String(body.password || ""));
    if (!ok) {
      failures.set(account.id, { count: (fail && fail.until > now ? fail.count : 0) + 1, until: now + LOCK_MS });
      return NextResponse.json({ error: "비밀번호가 맞지 않습니다." }, { status: 401 });
    }
  } else if (String(body.confirm || "").trim() !== CONFIRM_TEXT) {
    return NextResponse.json({ error: `확인 문구 '${CONFIRM_TEXT}'를 정확히 입력해 주세요.` }, { status: 400 });
  }
  failures.delete(account.id);

  const reason = REASONS.includes(String(body.reason)) ? String(body.reason) : null;
  try {
    if ((await fieldVisitsOfAccount(account.id)).some(visitMoneyPending)) {
      return NextResponse.json({ error: "결제한 임장 요청이 아직 끝나지 않았습니다. 임장 요청 화면에서 취소하거나 환불이 끝난 뒤 탈퇴해 주세요." }, { status: 409 });
    }
    const member = await unlinkMemberFromAccount(account.id);
    await deleteFieldVisitsOfAccount(account.id);
    await deleteAccountInquiries(account.id);
    await deleteAccountPush(account.id);
    await deleteAccountWatchlist(account.id);
    await withdrawAccount(account, reason);
    const response = NextResponse.json({
      ok: true,
      hadMembership: Boolean(member && ["pending", "active", "grace"].includes(memberStatus(member))),
    });
    clearSessionCookie(response);
    response.cookies.set({ name: MEMBER_COOKIE, value: "", httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 0 });
    return response;
  } catch (error) {
    console.error("[auth/withdraw] failed:", error);
    return NextResponse.json({ error: "탈퇴 처리 중 문제가 생겼습니다. 잠시 뒤 다시 시도해 주세요." }, { status: 500 });
  }
}
