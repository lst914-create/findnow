import { NextRequest, NextResponse } from "next/server";
import { accountFromRequest } from "@/lib/accountStore";
import { addAccountInquiries, getAccountInquiries, removeAccountInquiry, visitorKeyMatches, type InquiryRef } from "@/lib/inquiryStore";
import { getPartnerProfile, getPartnerThread, partnerStoreConfigured, savePartnerThread } from "@/lib/partnerStore";

export const dynamic = "force-dynamic";

const LIMIT = 30;
const sameOrigin = (request: NextRequest) => {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try { return new URL(origin).host === request.headers.get("host"); } catch { return false; }
};

/**
 * 내 문의 목록과 새 답변 수. 대화를 읽은 것으로 바꾸지 않는다.
 * 이 브라우저에 저장된 문의(rows: 열람 키 포함)와 로그인한 계정의 문의를 합쳐 돌려준다.
 * link=true면 이 브라우저의 문의를 로그인한 계정에도 저장한다.
 */
export async function POST(request: NextRequest) {
  if (!partnerStoreConfigured()) return NextResponse.json({ error: "저장소 설정이 없습니다." }, { status: 503 });
  if (!sameOrigin(request)) return NextResponse.json({ error: "요청 출처를 확인해 주세요." }, { status: 403 });
  const body = (await request.json().catch(() => null)) as { rows?: unknown; link?: unknown } | null;
  const local = (Array.isArray(body?.rows) ? body.rows : []).slice(0, LIMIT)
    .filter((row): row is { partnerId: string; threadId: string; key: string } => Boolean(row) && typeof row.partnerId === "string" && typeof row.threadId === "string");
  const account = await accountFromRequest(request);
  const saved = account ? (await getAccountInquiries(account.id)).slice(0, LIMIT) : [];
  const keys = new Map(local.map((row) => [row.threadId, row.key]));
  const targets = new Map([...local, ...saved].map((row) => [row.threadId, row.partnerId]));
  const names = new Map(saved.map((row) => [row.threadId, row.partnerName]));

  const linked: InquiryRef[] = [];
  const rows = (await Promise.all([...targets].map(async ([threadId, partnerId]) => {
    const thread = await getPartnerThread(partnerId, threadId).catch(() => null);
    if (!thread) return null;
    const mine = Boolean(account && thread.account_id === account.id);
    if (!mine && !visitorKeyMatches(thread, keys.get(threadId))) return null;
    let inAccount = mine;
    if (body?.link === true && account && !thread.account_id) {
      thread.account_id = account.id;
      await savePartnerThread(thread, true);
      const partnerName = (await getPartnerProfile(partnerId))?.display_name || "";
      names.set(threadId, partnerName);
      linked.push({ partnerId, threadId, partnerName, subject: thread.subject, kind: thread.kind, createdAt: thread.created_at });
      inAccount = true;
    }
    return {
      partnerId, threadId, partnerName: names.get(threadId) || "", subject: thread.subject, kind: thread.kind, createdAt: thread.created_at, updatedAt: thread.updated_at,
      closed: thread.status === "closed" || thread.status === "hidden", answered: thread.messages.some((message) => message.from === "partner"),
      unread: thread.visitor_unread || 0, inAccount,
    };
  }))).filter((row) => row !== null).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  if (account) await addAccountInquiries(account.id, linked);
  return NextResponse.json({ rows, loggedIn: Boolean(account) }, { headers: { "Cache-Control": "private, no-store" } });
}

/** 로그인한 계정의 문의함 목록에서 뺀다. */
export async function DELETE(request: NextRequest) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "요청 출처를 확인해 주세요." }, { status: 403 });
  const account = await accountFromRequest(request);
  if (!account) return NextResponse.json({ error: "로그인이 필요합니다." }, { status: 401 });
  await removeAccountInquiry(account.id, request.nextUrl.searchParams.get("threadId") || "");
  return NextResponse.json({ ok: true });
}
