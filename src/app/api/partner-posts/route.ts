import { renewalView } from "@/lib/renewalView";
import masterApartments from "@/lib/apartments-master.json";
import apartmentOverrides from "@/lib/apartment-overrides.json";
import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { listingPriceLabel, parseListingDetail, type ListingDetail } from "@/lib/partnerListing";
import { getPartnerProfile, getPartnerPost, partnerSecretMatches, partnerStoreConfigured, savePartnerPost, partnerMembershipLive, isPartnerPhotoRef, PARTNER_PHOTO_LIMIT } from "@/lib/partnerStore";

export async function POST(request: NextRequest) {
  if (!partnerStoreConfigured()) return NextResponse.json({ error: "지금은 저장소에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요." }, { status: 503 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "요청 형식을 확인해 주세요." }, { status: 400 }); }
  const partnerId = typeof body.partnerId === "string" ? body.partnerId : "";
  const secret = request.headers.get("x-partner-secret") || "";
  if (!partnerId || !secret) return NextResponse.json({ error: "파트너 관리 인증이 필요합니다." }, { status: 401 });
  if (!(["listing", "coupon", "event", "banner"] as unknown[]).includes(body.kind) || typeof body.title !== "string" || typeof body.body !== "string" || typeof body.region !== "string") return NextResponse.json({ error: "유형, 제목, 내용, 지역을 입력해 주세요." }, { status: 400 });
  try {
    const profile = await getPartnerProfile(partnerId);
    if (!profile || !partnerSecretMatches(profile, secret)) return NextResponse.json({ error: "파트너 관리 인증을 확인해 주세요." }, { status: 401 });
    if (profile.status !== "approved" || !partnerMembershipLive(profile)) return NextResponse.json({ error: "프로필 승인과 유료 이용 활성화 후 콘텐츠를 등록할 수 있습니다." }, { status: 403 });
    const renewalId=typeof body.renewalId==='string'?body.renewalId.trim():'';
    const apartmentId=typeof body.apartmentId==='string'?body.apartmentId.trim():'';
    if(profile.role==='realtor'&&(body.kind!=='listing'||Boolean(renewalId)===Boolean(apartmentId)))return NextResponse.json({error:'아파트 또는 정비사업 한 곳을 선택해 주세요.'},{status:400});
    if(renewalId&&(profile.role!=='realtor'||!(await renewalView())?.catalog?.some(t=>t.id===renewalId&&!/해제|청산|폐지|준공|해산/.test(t.stage))))return NextResponse.json({error:'현재 등록 가능한 정비사업을 선택해 주세요.'},{status:400});
    // 아파트 매물은 거래유형·가격을 따로 받아 단지 상세 매물 카드에 쓴다
    let listing: ListingDetail | null = null;
    if (profile.role === "realtor" && apartmentId) {
      const parsed = parseListingDetail(body.listing);
      if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
      listing = parsed;
    }
    if (profile.role === "business" && body.kind === "listing") return NextResponse.json({ error: "로컬 파트너는 쿠폰·이벤트·오픈 배너만 등록할 수 있습니다." }, { status: 400 });
    // 오픈 이벤트 배너: 로컬 파트너가 신규 입주 단지 상세페이지에 기간을 정해 노출한다.
    let endsAt: string | null = null;
    if (body.kind === "banner") {
      if (profile.role !== "business") return NextResponse.json({ error: "오픈 이벤트 배너는 로컬 파트너 전용입니다." }, { status: 400 });
      const apt = [...(masterApartments as { id: string; name: string; built_year?: number | null }[]), ...(apartmentOverrides as { id: string; name: string; built_year?: number | null }[])].find((row) => row.id === apartmentId);
      if (!apt) return NextResponse.json({ error: "배너를 띄울 단지를 목록에서 선택해 주세요." }, { status: 400 });
      const year = new Date().getFullYear();
      if (apt.built_year && apt.built_year < year - 3) return NextResponse.json({ error: `${apt.name}의 준공연도는 ${apt.built_year}년입니다. 배너는 최근 3년 이내 입주했거나 입주 예정인 단지에만 띄울 수 있습니다.` }, { status: 400 });
      const ends = typeof body.endsAt === "string" ? Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(body.endsAt) ? `${body.endsAt}T23:59:59+09:00` : body.endsAt) : NaN;
      if (!Number.isFinite(ends) || ends < Date.now() || ends > Date.now() + 62 * 86400000) return NextResponse.json({ error: "배너 종료일은 오늘부터 60일 이내로 정해 주세요." }, { status: 400 });
      endsAt = new Date(ends).toISOString();
    }
    let contactUrl: string | null = null;
    if (typeof body.contactUrl === "string" && body.contactUrl.trim()) {
      try {
        const parsed = new URL(body.contactUrl.trim());
        if (!["https:", "http:", "tel:"].includes(parsed.protocol)) return NextResponse.json({ error: "문의 링크는 http, https, tel 주소만 등록할 수 있습니다." }, { status: 400 });
        contactUrl = parsed.toString().slice(0, 500);
      } catch { return NextResponse.json({ error: "문의 링크 형식을 확인해 주세요." }, { status: 400 }); }
    }
    const now = new Date().toISOString();
    const post = {
      id: randomUUID(), partner_id: partnerId, kind: body.kind as "listing" | "coupon" | "event" | "banner", title: body.title.trim().slice(0, 120), body: body.body.trim().slice(0, 2000), region: body.region.trim().slice(0, 120),
      renewal_id: renewalId||null,
      ends_at: endsAt,
      apartment_id: typeof body.apartmentId === "string" ? body.apartmentId.trim().slice(0, 120) : null,
      price_text: listing ? listingPriceLabel(listing) : typeof body.priceText === "string" ? body.priceText.slice(0, 100) : null, contact_url: contactUrl,
      listing,
      photos: Array.isArray(body.photos) ? [...new Set((body.photos as unknown[]).filter((ref) => isPartnerPhotoRef(ref, partnerId)))].slice(0, PARTNER_PHOTO_LIMIT) : [],
      status: "pending" as const, created_at: now, updated_at: now,
    };
    await savePartnerPost(post);
    return NextResponse.json({ post, message: "등록 요청을 받았습니다. 관리자 검수 후 공개됩니다." }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "콘텐츠를 저장하지 못했습니다." }, { status: 503 });
  }
}

export async function PATCH(request: NextRequest) {
  if (!partnerStoreConfigured()) return NextResponse.json({ error: "지금은 저장소에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요." }, { status: 503 });
  let body: { partnerId?: string; postId?: string; status?: string };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "요청 형식을 확인해 주세요." }, { status: 400 }); }
  const secret = request.headers.get("x-partner-secret") || "";
  if (!body.partnerId || !body.postId || body.status !== "archived" || !secret) return NextResponse.json({ error: "게시물 중지 요청 정보가 올바르지 않습니다." }, { status: 400 });
  try {
    const [profile, post] = await Promise.all([getPartnerProfile(body.partnerId), getPartnerPost(body.postId)]);
    if (!profile || !partnerSecretMatches(profile, secret)) return NextResponse.json({ error: "파트너 관리 인증을 확인해 주세요." }, { status: 401 });
    if (!post || post.partner_id !== profile.id) return NextResponse.json({ error: "게시물을 찾을 수 없습니다." }, { status: 404 });
    post.status = "archived"; post.updated_at = new Date().toISOString(); await savePartnerPost(post);
    return NextResponse.json({ ok: true, post: { id: post.id, status: post.status } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "게시물을 중지하지 못했습니다." }, { status: 503 });
  }
}
