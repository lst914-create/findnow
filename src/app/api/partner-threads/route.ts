import { createHash, randomBytes, randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  getPartnerCustomers, getPartnerProfile, getPartnerThread, listPartnerThreads, partnerMembershipLive, partnerStoreConfigured,
  publicQna, savePartnerCustomers, savePartnerThread, visitorThread, type PartnerCustomer, type PartnerThread,
} from "@/lib/partnerStore";

// 방문자 쪽 1:1 문의(중개사)와 주민 Q&A(로컬 파트너).
const hashKey = (key: string) => createHash("sha256").update(key).digest("hex");
const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");
const sameOrigin = (request: NextRequest) => {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try { return new URL(origin).host === request.nextUrl.host; } catch { return false; }
};
const recentCreates = new Map<string, number[]>();
function rateLimited(request: NextRequest) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const now = Date.now();
  const hits = (recentCreates.get(ip) || []).filter((at) => now - at < 3600_000);
  hits.push(now); recentCreates.set(ip, hits);
  return hits.length > 10; // 한 시간에 새 문의 10건까지
}

export async function GET(request: NextRequest) {
  if (!partnerStoreConfigured()) return NextResponse.json({ error: "저장소 설정이 없습니다." }, { status: 503 });
  const partnerId = request.nextUrl.searchParams.get("partnerId") || "";
  const threadId = request.nextUrl.searchParams.get("threadId");
  if (threadId) {
    const key = request.headers.get("x-visitor-key") || "";
    const thread = await getPartnerThread(partnerId, threadId);
    if (!thread || thread.visitor_key_hash !== hashKey(key)) return NextResponse.json({ error: "문의를 찾을 수 없습니다." }, { status: 404 });
    if (thread.visitor_unread) { thread.visitor_unread = 0; await savePartnerThread(thread); }
    const profile = await getPartnerProfile(partnerId);
    return NextResponse.json({ thread: visitorThread(thread), partner: profile ? { id: profile.id, display_name: profile.display_name, role: profile.role } : null }, { headers: { "Cache-Control": "no-store" } });
  }
  if (request.nextUrl.searchParams.get("public") === "qna") {
    const threads = await listPartnerThreads(partnerId).catch(() => []);
    const rows = threads.filter((t) => t.kind === "qna" && t.public && t.status !== "hidden" && t.messages.some((m) => m.from === "partner"))
      .sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 20).map(publicQna);
    return NextResponse.json({ qna: rows });
  }
  return NextResponse.json({ error: "조회 조건이 필요합니다." }, { status: 400 });
}

export async function POST(request: NextRequest) {
  if (!partnerStoreConfigured()) return NextResponse.json({ error: "저장소 설정이 없습니다." }, { status: 503 });
  if (!sameOrigin(request)) return NextResponse.json({ error: "요청 출처를 확인해 주세요." }, { status: 403 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "요청 형식을 확인해 주세요." }, { status: 400 }); }
  const kind = body.kind === "qna" ? "qna" : body.kind === "chat" ? "chat" : null;
  const partnerId = text(body.partnerId, 64), name = text(body.name, 30), message = text(body.body, 2000);
  const contact = text(body.contact, 60);
  if (!kind || !partnerId || !name || message.length < 2) return NextResponse.json({ error: "이름과 문의 내용을 입력해 주세요." }, { status: 400 });
  if (kind === "chat" && !contact) return NextResponse.json({ error: "답변을 받을 연락처(전화 또는 이메일)를 입력해 주세요." }, { status: 400 });
  if (body.agree !== true) return NextResponse.json({ error: "문의 내용과 연락처를 이 파트너에게 전달하는 데 동의해 주세요." }, { status: 400 });
  if (rateLimited(request)) return NextResponse.json({ error: "짧은 시간에 문의가 너무 많습니다. 잠시 후 다시 시도해 주세요." }, { status: 429 });
  const profile = await getPartnerProfile(partnerId).catch(() => null);
  const roleOk = profile && (kind === "chat" ? profile.role === "realtor" : profile.role === "business");
  if (!profile || !roleOk || profile.status !== "approved" || !partnerMembershipLive(profile)) return NextResponse.json({ error: "지금 문의를 받을 수 없는 파트너입니다." }, { status: 404 });

  const visitorKey = randomBytes(24).toString("base64url");
  const now = new Date().toISOString();
  const context = (body.context && typeof body.context === "object" ? body.context : {}) as Record<string, unknown>;
  const thread: PartnerThread = {
    id: randomUUID(), partner_id: profile.id, kind, visitor_key_hash: hashKey(visitorKey), visitor_name: name,
    visitor_contact: contact || null, subject: text(body.subject, 120) || message.slice(0, 40),
    context: { apartment_id: text(context.apartmentId, 120) || null, renewal_id: text(context.renewalId, 120) || null, post_id: text(context.postId, 64) || null, label: text(context.label, 120) || null },
    status: "open", public: kind === "qna" && body.public !== false, messages: [{ id: randomUUID(), from: "visitor", body: message, at: now }],
    partner_unread: 1, visitor_unread: 0, created_at: now, updated_at: now,
  };
  await savePartnerThread(thread);
  if (kind === "chat") {
    // 고객 DB에 자동 등록 (같은 연락처면 기존 고객에 연결)
    const customers: PartnerCustomer[] = await getPartnerCustomers(profile.id).catch(() => [] as PartnerCustomer[]);
    const existing = customers.find((c) => c.contact && c.contact === contact);
    if (existing) { existing.thread_id = thread.id; existing.updated_at = now; if (existing.stage === "종료") existing.stage = "신규"; }
    else customers.unshift({ id: randomUUID(), name, contact, source: "chat", thread_id: thread.id, interest: thread.context.label || thread.subject, stage: "신규", memo: "", next_action_at: null, created_at: now, updated_at: now });
    await savePartnerCustomers(profile.id, customers.slice(0, 5000));
  }
  return NextResponse.json({ thread: visitorThread(thread), visitorKey, partner: { id: profile.id, display_name: profile.display_name, role: profile.role } }, { status: 201 });
}

export async function PATCH(request: NextRequest) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "요청 출처를 확인해 주세요." }, { status: 403 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "요청 형식을 확인해 주세요." }, { status: 400 }); }
  const thread = await getPartnerThread(text(body.partnerId, 64), text(body.threadId, 64));
  const key = request.headers.get("x-visitor-key") || "";
  if (!thread || thread.visitor_key_hash !== hashKey(key)) return NextResponse.json({ error: "문의를 찾을 수 없습니다." }, { status: 404 });
  const message = text(body.body, 2000);
  if (message.length < 1) return NextResponse.json({ error: "내용을 입력해 주세요." }, { status: 400 });
  if (thread.status === "closed" || thread.status === "hidden") return NextResponse.json({ error: "종료된 문의입니다. 새로 문의해 주세요." }, { status: 409 });
  if (thread.messages.length >= 200) return NextResponse.json({ error: "대화가 길어 새 문의로 이어 주세요." }, { status: 409 });
  thread.messages.push({ id: randomUUID(), from: "visitor", body: message, at: new Date().toISOString() });
  thread.status = "open"; thread.partner_unread += 1; thread.visitor_unread = 0;
  await savePartnerThread(thread);
  return NextResponse.json({ thread: visitorThread(thread) });
}
