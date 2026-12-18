import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { authenticatePartner, getPartnerThread, listPartnerThreads, partnerMembershipLive, savePartnerThread } from "@/lib/partnerStore";

// 파트너 문의함: 목록·답변·공개/숨김·종료.
export async function GET(request: NextRequest) {
  const profile = await authenticatePartner(request.nextUrl.searchParams.get("partnerId"), request.headers.get("x-partner-secret"));
  if (!profile) return NextResponse.json({ error: "파트너 관리 인증을 확인해 주세요." }, { status: 401 });
  const threads = (await listPartnerThreads(profile.id)).sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  return NextResponse.json({
    threads: threads.map(({ visitor_key_hash: _k, ...rest }) => { void _k; return rest; }),
    unread: threads.reduce((sum, t) => sum + (t.partner_unread || 0), 0),
  }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "요청 형식을 확인해 주세요." }, { status: 400 }); }
  const profile = await authenticatePartner(body.partnerId, request.headers.get("x-partner-secret"));
  if (!profile) return NextResponse.json({ error: "파트너 관리 인증을 확인해 주세요." }, { status: 401 });
  const thread = typeof body.threadId === "string" ? await getPartnerThread(profile.id, body.threadId) : null;
  if (!thread) return NextResponse.json({ error: "문의를 찾을 수 없습니다." }, { status: 404 });
  switch (body.action) {
    case "reply": {
      if (!partnerMembershipLive(profile)) return NextResponse.json({ error: "유료 이용 기간이 끝나 답변할 수 없습니다. 연장 후 이용해 주세요." }, { status: 403 });
      const message = typeof body.body === "string" ? body.body.trim().slice(0, 2000) : "";
      if (!message) return NextResponse.json({ error: "답변 내용을 입력해 주세요." }, { status: 400 });
      thread.messages.push({ id: randomUUID(), from: "partner", body: message, at: new Date().toISOString() });
      thread.status = "answered"; thread.partner_unread = 0; thread.visitor_unread += 1;
      break;
    }
    case "read": thread.partner_unread = 0; break;
    case "close": thread.status = "closed"; thread.partner_unread = 0; break;
    case "reopen": thread.status = "open"; break;
    case "publish": if (thread.kind === "qna") thread.public = true; break;
    case "hide": thread.public = false; break;
    default: return NextResponse.json({ error: "지원하지 않는 작업입니다." }, { status: 400 });
  }
  await savePartnerThread(thread);
  const { visitor_key_hash: _k, ...rest } = thread; void _k;
  return NextResponse.json({ thread: rest });
}
