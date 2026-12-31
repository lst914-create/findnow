import { NextRequest, NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/adminAuth";
import { listMembers, memberStatus } from "@/lib/memberStore";
import { applyLegacyReplacement, autoRejectDuplicatePartners, getPartnerPost, getPartnerProfile, listPartnerPosts, listPartnerProfiles, partnerStoreConfigured, safePartnerAdminProfile, savePartnerPost, savePartnerProfile } from "@/lib/partnerStore";

export async function GET(request: NextRequest) {
  if (!await isAdminRequest(request)) return NextResponse.json({ error: "인증이 필요합니다." }, { status: 401 });
  if (!partnerStoreConfigured()) return NextResponse.json({ error: "Cloudflare R2 저장소 설정이 없습니다." }, { status: 503 });
  try {
    const [rawPartners, posts, members] = await Promise.all([listPartnerProfiles(), listPartnerPosts(), listMembers().catch(() => [])]);
    // 먼저 들어온 신청이 있는 중복 신청은 자동 반려
    const partners = await autoRejectDuplicatePartners(rawPartners);
    // 가입 때 함께 접수된 요금제 신청 (가장 최근 것)
    const planOf = (partnerId: string) => {
      const m = members.filter((row) => row.partner_id === partnerId).sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
      return m ? { id: m.id, cycle: m.cycle, status: memberStatus(m), period_end: m.period_end, depositor: `${m.name}${m.id.slice(0, 4)}` } : null;
    };
    return NextResponse.json({ partners: partners.sort((a, b) => b.created_at.localeCompare(a.created_at)).map((p) => ({ ...safePartnerAdminProfile(p), member: planOf(p.id) })), posts: posts.sort((a, b) => b.created_at.localeCompare(a.created_at)) });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "파트너 검수 목록을 불러오지 못했습니다." }, { status: 503 });
  }
}

export async function PATCH(request: NextRequest) {
  if (!await isAdminRequest(request)) return NextResponse.json({ error: "인증이 필요합니다." }, { status: 401 });
  if (!partnerStoreConfigured()) return NextResponse.json({ error: "Cloudflare R2 저장소 설정이 없습니다." }, { status: 503 });
  let body: { kind?: string; id?: string; status?: string; verified?: boolean; membershipStatus?: string; reason?: string };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "요청 형식을 확인해 주세요." }, { status: 400 }); }
  if (!body.id || (body.kind !== "profile" && body.kind !== "post") || (!body.status && !body.membershipStatus && typeof body.verified !== "boolean")) return NextResponse.json({ error: "대상과 변경할 상태가 필요합니다." }, { status: 400 });
  const allowed = body.kind === "profile" ? ["pending", "approved", "rejected", "suspended"] : ["pending", "approved", "rejected", "archived"];
  if (body.status && !allowed.includes(body.status)) return NextResponse.json({ error: "허용되지 않는 검수 상태입니다." }, { status: 400 });
  if (body.membershipStatus && !["inactive", "active", "expired"].includes(body.membershipStatus)) return NextResponse.json({ error: "허용되지 않는 이용 상태입니다." }, { status: 400 });
  // 반려할 때 적은 사유는 신청한 본인 화면에 보인다. 다른 상태로 바꾸면 지운다.
  const note = body.status === "rejected" && typeof body.reason === "string" ? body.reason.trim().slice(0, 300) || null : null;
  try {
    const now = new Date().toISOString();
    if (body.kind === "profile") {
      const profile = await getPartnerProfile(body.id);
      if (!profile) return NextResponse.json({ error: "대상을 찾을 수 없습니다." }, { status: 404 });
      if (body.status) { profile.status = body.status as typeof profile.status; profile.reviewed_at = now; profile.review_note = note; }
      if (body.membershipStatus) profile.membership_status = body.membershipStatus as typeof profile.membership_status;
      if (typeof body.verified === "boolean") profile.verified = body.verified;
      profile.updated_at = now; await savePartnerProfile(profile);
      // 대체 요청이 있는 새 신청을 승인하면, 그때 예전(비밀번호 없는) 신청을 반려하고 멤버십을 옮긴다
      if (body.status === "approved") await applyLegacyReplacement(profile);
      return NextResponse.json({ ok: true, record: { id: profile.id, status: profile.status, membership_status: profile.membership_status, verified: profile.verified } });
    }
    const post = await getPartnerPost(body.id);
    if (!post) return NextResponse.json({ error: "대상을 찾을 수 없습니다." }, { status: 404 });
    if (body.status) { post.status = body.status as typeof post.status; post.review_note = note; }
    post.updated_at = now; await savePartnerPost(post);
    return NextResponse.json({ ok: true, record: { id: post.id, status: post.status } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "검수 상태를 저장하지 못했습니다." }, { status: 503 });
  }
}
