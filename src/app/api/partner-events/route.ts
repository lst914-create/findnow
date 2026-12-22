import { createHash, randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getPartnerProfile, getPartnerPost, partnerStoreConfigured, savePartnerEvent, partnerMembershipLive } from "@/lib/partnerStore";

const VISITOR_COOKIE = "findnow_partner_visitor";
export async function POST(request: NextRequest) {
  if (!partnerStoreConfigured()) return NextResponse.json({ error: "지금은 저장소에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요." }, { status: 503 });
  const origin = request.headers.get("origin");
  if (origin) {
    try { if (new URL(origin).host !== request.nextUrl.host) return NextResponse.json({ error: "요청 출처를 확인해 주세요." }, { status: 403 }); }
    catch { return NextResponse.json({ error: "요청 출처를 확인해 주세요." }, { status: 403 }); }
  }
  let body: { partnerId?: string; postId?: string; eventType?: string };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "요청 형식을 확인해 주세요." }, { status: 400 }); }
  if (!body.partnerId || !(["view", "click", "lead"] as string[]).includes(body.eventType || "")) return NextResponse.json({ error: "이벤트 정보가 올바르지 않습니다." }, { status: 400 });
  try {
    const profile = await getPartnerProfile(body.partnerId);
    if (!profile || profile.status !== "approved" || !partnerMembershipLive(profile) || !profile.public_contact) return NextResponse.json({ error: "공개 중인 파트너가 아닙니다." }, { status: 404 });
    if (body.postId) {
      const post = await getPartnerPost(body.postId);
      if (!post || post.partner_id !== profile.id || post.status !== "approved") return NextResponse.json({ error: "공개 게시물이 아닙니다." }, { status: 404 });
    }
    const now = new Date();
    const day = now.toISOString().slice(0, 10);
    const visitorToken = request.cookies.get(VISITOR_COOKIE)?.value || randomUUID();
    const scope = `${profile.id}:${body.postId || "profile"}:${body.eventType}:${day}:${visitorToken}`;
    const id = createHash("sha256").update(scope).digest("hex");
    await savePartnerEvent({ id, partner_id: profile.id, post_id: body.postId || null, event_type: body.eventType as "view" | "click" | "lead", occurred_at: now.toISOString() });
    const response = NextResponse.json({ ok: true });
    if (!request.cookies.get(VISITOR_COOKIE)) response.cookies.set({ name: VISITOR_COOKIE, value: visitorToken, httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 31536000 });
    return response;
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "통계를 기록하지 못했습니다." }, { status: 503 });
  }
}
