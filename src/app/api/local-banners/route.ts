import { NextRequest, NextResponse } from "next/server";
import { isTestViewer } from "@/lib/memberSession";
import { listPartnerPosts, listPartnerProfiles, partnerMembershipLive, isPublicPartner, partnerStoreConfigured } from "@/lib/partnerStore";

// 단지 상세페이지에 띄울 로컬 파트너 오픈 이벤트 배너 (승인·이용 기간·배너 기간 안의 것만).
export async function GET(request: NextRequest) {
  const aptId = request.nextUrl.searchParams.get("aptId");
  if (!aptId || !partnerStoreConfigured()) return NextResponse.json({ banners: [] });
  try {
    const now = Date.now();
    const [profiles, posts, testViewer] = await Promise.all([listPartnerProfiles(), listPartnerPosts(), isTestViewer(request)]);
    const live = new Map(profiles.filter((p) => p.role === "business" && p.status === "approved" && partnerMembershipLive(p) && isPublicPartner(p, testViewer)).map((p) => [p.id, p]));
    const banners = posts
      .filter((post) => post.kind === "banner" && post.status === "approved" && post.apartment_id === aptId && live.has(post.partner_id) && (!post.ends_at || Date.parse(post.ends_at) > now))
      .map((post) => { const p = live.get(post.partner_id)!; return { id: post.id, partner_id: p.id, partner_name: p.display_name, category: p.category, verified: p.verified, phone: p.phone, title: post.title, body: post.body, contact_url: post.contact_url, ends_at: post.ends_at }; });
    return NextResponse.json({ banners }, { headers: { "Cache-Control": testViewer ? "private, no-store" : "public, s-maxage=120" } });
  } catch {
    return NextResponse.json({ banners: [] });
  }
}
