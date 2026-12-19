import { NextRequest, NextResponse } from "next/server";
import { SUPPORT_FAQ } from "@/data/supportFaq";
import { newSupportTicketId, saveSupportTicket, SUPPORT_TOPICS, supportStoreConfigured, type SupportTopic } from "@/lib/supportStore";

export const dynamic = "force-dynamic";

const FAQ_IDS = new Set(SUPPORT_FAQ.map((faq) => faq.id));

// 같은 접속지에서 1시간에 5건까지 (서버 인스턴스 메모리 기준 — 도배 방지용이라 이 정도면 충분)
const WINDOW_MS = 60 * 60 * 1000;
const MAX_PER_WINDOW = 5;
const recent = new Map<string, number[]>();

function rateLimited(request: NextRequest) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
  const now = Date.now();
  const hits = (recent.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  if (hits.length >= MAX_PER_WINDOW) {
    recent.set(ip, hits);
    return true;
  }
  hits.push(now);
  recent.set(ip, hits);
  if (recent.size > 5000) recent.clear();
  return false;
}

function text(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "요청 형식이 올바르지 않습니다." }, { status: 400 });
  }

  // 봇이 채우는 숨은 칸. 채워져 있으면 저장하지 않고 성공처럼 응답한다.
  if (text(body.website, 100)) return NextResponse.json({ ok: true, id: null });

  const topic = text(body.topic, 20) as SupportTopic;
  const message = text(body.message, 1000);
  const contact = text(body.contact, 100) || null;
  const page = text(body.page, 200) || null;
  const faqShown = Array.isArray(body.faqShown)
    ? body.faqShown.filter((id): id is string => typeof id === "string" && FAQ_IDS.has(id)).slice(0, 6)
    : [];

  if (!SUPPORT_TOPICS.includes(topic)) return NextResponse.json({ error: "문의 종류를 골라 주세요." }, { status: 400 });
  if (message.length < 5) return NextResponse.json({ error: "문의 내용을 5자 이상 적어 주세요." }, { status: 400 });
  if (!supportStoreConfigured()) return NextResponse.json({ error: "지금은 문의를 저장할 수 없습니다. 잠시 뒤 다시 시도해 주세요." }, { status: 503 });
  if (rateLimited(request)) return NextResponse.json({ error: "문의가 너무 자주 접수되었습니다. 1시간 뒤 다시 시도해 주세요." }, { status: 429 });

  const now = new Date();
  const ticket = {
    id: newSupportTicketId(now),
    createdAt: now.toISOString(),
    topic,
    message,
    contact,
    page: page && page.startsWith("/") ? page : null,
    faqShown,
    status: "open" as const,
    adminNote: null,
    doneAt: null,
  };
  try {
    await saveSupportTicket(ticket);
  } catch {
    return NextResponse.json({ error: "문의를 저장하지 못했습니다. 잠시 뒤 다시 시도해 주세요." }, { status: 502 });
  }
  return NextResponse.json({ ok: true, id: ticket.id }, { headers: { "Cache-Control": "no-store" } });
}
