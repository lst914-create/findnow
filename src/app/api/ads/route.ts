/** Approved, activated apartment-targeted realtor placements stored in Cloudflare R2. */
import { createHash, randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import type { RealtorAd, AdImpression, AdSlotPosition } from "@/types/report";
import { isTestViewer } from "@/lib/memberSession";
import { getPartnerPost, getPartnerProfile, listPartnerPosts, listPartnerProfiles, partnerStoreConfigured, savePartnerEvent, partnerMembershipLive, isPublicPartner } from "@/lib/partnerStore";

const VISITOR_COOKIE = "findnow_partner_visitor";
export async function GET(req: NextRequest) {
  if (!partnerStoreConfigured()) return NextResponse.json({ ads: [], total: 0 });
  const slot = req.nextUrl.searchParams.get("slot") as AdSlotPosition | null;
  const aptId = req.nextUrl.searchParams.get("aptId");
  try {
    const [profiles, posts, testViewer] = await Promise.all([listPartnerProfiles(), listPartnerPosts(), isTestViewer(req)]);
    const profileById = new Map(profiles.filter((profile) => profile.role === "realtor" && profile.status === "approved" && partnerMembershipLive(profile) && isPublicPartner(profile, testViewer)).map((profile) => [profile.id, profile]));
    const ads: RealtorAd[] = [];
    for (const post of posts) {
      const profile = profileById.get(post.partner_id);
      if (post.renewal_id || !profile || post.status !== "approved" || post.kind !== "listing" || (aptId && post.apartment_id !== aptId)) continue;
      const startDate = post.created_at;
      const endDate = new Date(Date.parse(startDate) + 365 * 86400000).toISOString();
      ads.push({ id: post.id, realtorId: profile.id, agencyName: profile.display_name, realtorName: profile.owner_name, phone: profile.phone,
        specialtyAptIds: post.apartment_id ? [post.apartment_id] : [], specialtyRegions: [profile.region], isVerified: profile.verified,
        badges: profile.verified ? ["공식파트너"] : [], slot: slot || "apt_detail_top", startDate, endDate,
        ctaType: post.contact_url ? "url" : "phone", ctaTarget: post.contact_url || `tel:${profile.phone}`, tagline: post.title,
        photos: post.photos || [], description: post.body, priceText: post.price_text,
        listing: post.listing ?? null, agencyTagline: profile.tagline, createdAt: post.created_at });
    }
    ads.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    return NextResponse.json({ ads, total: ads.length });
  } catch (error) {
    console.error("[ads] Cloudflare R2 partner query failed", error);
    return NextResponse.json({ ads: [], total: 0 });
  }
}

export async function POST(req: NextRequest) {
  if (!partnerStoreConfigured()) return NextResponse.json({ error: "지금은 저장소에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요." }, { status: 503 });
  let body: Partial<AdImpression>;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "invalid json" }, { status: 400 }); }
  if (!body.adId || !body.action || !["view", "click", "contact"].includes(body.action)) return NextResponse.json({ error: "adId and valid action required" }, { status: 400 });
  const origin = req.headers.get("origin");
  if (origin) { try { if (new URL(origin).host !== req.nextUrl.host) return NextResponse.json({ error: "요청 출처를 확인해 주세요." }, { status: 403 }); } catch { return NextResponse.json({ error: "요청 출처를 확인해 주세요." }, { status: 403 }); } }
  try {
    const [post, profile] = await (async () => {
      const foundPost = await getPartnerPost(body.adId!);
      return [foundPost, foundPost ? await getPartnerProfile(foundPost.partner_id) : null] as const;
    })();
    if (!post || post.status !== "approved" || !profile || profile.status !== "approved" || !partnerMembershipLive(profile)) return NextResponse.json({ error: "공개 매물을 찾을 수 없습니다." }, { status: 404 });
    const now = new Date(); const visitor = req.cookies.get(VISITOR_COOKIE)?.value || randomUUID();
    const action = body.action === "contact" ? "lead" : body.action;
    const scope = `${profile.id}:${post.id}:${action}:${now.toISOString().slice(0, 10)}:${visitor}`;
    const id = createHash("sha256").update(scope).digest("hex");
    await savePartnerEvent({ id, partner_id: profile.id, post_id: post.id, event_type: action as "view" | "click" | "lead", occurred_at: now.toISOString() });
    const response = NextResponse.json({ ok: true });
    if (!req.cookies.get(VISITOR_COOKIE)) response.cookies.set({ name: VISITOR_COOKIE, value: visitor, httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 31536000 });
    return response;
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "통계를 기록하지 못했습니다." }, { status: 503 });
  }
}
