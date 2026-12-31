import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { APARTMENTS_DATA, getCanonicalApartmentId } from "@/lib/apartments";
import { listingPriceLabel, parseListingDetail, type ListingDetail } from "@/lib/partnerListing";
import { authenticatePartner, getPartnerPost, isPartnerPhotoRef, partnerMembershipLive, partnerStoreConfigured, PARTNER_PHOTO_LIMIT, savePartnerPost, type PartnerPost, type PartnerProfile } from "@/lib/partnerStore";
import { renewalView } from "@/lib/renewalView";

type Fields = Pick<PartnerPost, "title" | "body" | "region" | "renewal_id" | "ends_at" | "apartment_id" | "price_text" | "contact_url" | "listing" | "photos" | "target_name">;
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** 등록과 수정이 같은 규칙으로 입력을 검사한다. */
async function readFields(profile: PartnerProfile, kind: PartnerPost["kind"], body: Record<string, unknown>): Promise<{ fields: Fields } | { error: string }> {
  const t = (key: string, max: number) => (typeof body[key] === "string" ? (body[key] as string).trim().slice(0, max) : "");
  const title = t("title", 120), text = t("body", 2000), region = t("region", 120);
  if (!title || !text || !region) return { error: "제목, 상세 설명, 노출 지역을 입력해 주세요." };
  const renewalId = t("renewalId", 120);
  const apartmentId = getCanonicalApartmentId(t("apartmentId", 120));
  if (profile.role === "realtor" && (kind !== "listing" || Boolean(renewalId) === Boolean(apartmentId))) return { error: "아파트 또는 정비사업 한 곳을 선택해 주세요." };
  if (profile.role === "business" && kind === "listing") return { error: "로컬 파트너는 쿠폰·이벤트·오픈 배너만 등록할 수 있습니다." };
  const zone = renewalId && profile.role === "realtor" ? (await renewalView())?.catalog?.find((z) => z.id === renewalId && !/해제|청산|폐지|준공|해산/.test(z.stage)) : undefined;
  if (renewalId && !zone) return { error: "현재 등록 가능한 정비사업을 선택해 주세요." };
  const apartment = apartmentId ? APARTMENTS_DATA.find((row) => row.id === apartmentId) : undefined;
  if (apartmentId && !apartment) return { error: "단지를 목록에서 다시 골라 주세요." };
  // 아파트 매물은 거래유형·가격을 따로 받아 단지 상세 매물 카드에 쓴다
  let listing: ListingDetail | null = null;
  if (profile.role === "realtor" && apartmentId) {
    const parsed = parseListingDetail(body.listing);
    if ("error" in parsed) return { error: parsed.error };
    listing = parsed;
  }
  // 오픈 이벤트 배너: 로컬 파트너가 신규 입주 단지 상세페이지에 기간을 정해 노출한다.
  let endsAt: string | null = null;
  if (kind === "banner") {
    if (profile.role !== "business") return { error: "오픈 이벤트 배너는 로컬 파트너 전용입니다." };
    if (!apartment) return { error: "배너를 띄울 단지를 목록에서 선택해 주세요." };
    if (apartment.built_year && apartment.built_year < new Date().getFullYear() - 3) return { error: `${apartment.name}의 준공연도는 ${apartment.built_year}년입니다. 배너는 최근 3년 이내 입주했거나 입주 예정인 단지에만 띄울 수 있습니다.` };
    const ends = typeof body.endsAt === "string" ? Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(body.endsAt) ? `${body.endsAt}T23:59:59+09:00` : body.endsAt) : NaN;
    if (!Number.isFinite(ends) || ends < Date.now() || ends > Date.now() + 62 * 86400000) return { error: "배너 종료일은 오늘부터 60일 이내로 정해 주세요." };
    endsAt = new Date(ends).toISOString();
  }
  let contactUrl: string | null = null;
  if (t("contactUrl", 500)) {
    try {
      const parsed = new URL(t("contactUrl", 500));
      if (!["https:", "http:", "tel:"].includes(parsed.protocol)) return { error: "문의 링크는 http, https, tel 주소만 등록할 수 있습니다." };
      contactUrl = parsed.toString().slice(0, 500);
    } catch { return { error: "문의 링크 형식을 확인해 주세요." }; }
  }
  return {
    fields: {
      title, body: text, region, renewal_id: renewalId || null, ends_at: endsAt, apartment_id: apartmentId || null,
      price_text: listing ? listingPriceLabel(listing) : t("priceText", 100) || null, contact_url: contactUrl, listing,
      photos: Array.isArray(body.photos) ? [...new Set((body.photos as unknown[]).filter((ref): ref is string => isPartnerPhotoRef(ref, profile.id)))].slice(0, PARTNER_PHOTO_LIMIT) : [],
      target_name: apartment?.name ?? zone?.name ?? null,
    },
  };
}

/** 본인 확인 + 게시할 수 있는 상태인지 */
async function writer(request: NextRequest, partnerId: unknown) {
  const profile = await authenticatePartner(partnerId, request.headers.get("x-partner-secret"));
  if (!profile) return { error: bad("파트너 관리 인증을 확인해 주세요.", 401) };
  return { profile, canPost: profile.status === "approved" && partnerMembershipLive(profile) };
}
const NOT_OPEN = "프로필 승인과 이용 시작 후 콘텐츠를 등록·수정할 수 있습니다.";

export async function POST(request: NextRequest) {
  if (!partnerStoreConfigured()) return bad("지금은 저장소에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.", 503);
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad("요청 형식을 확인해 주세요."); }
  const kind = body.kind as PartnerPost["kind"];
  if (!["listing", "coupon", "event", "banner"].includes(kind)) return bad("유형을 선택해 주세요.");
  try {
    const { profile, canPost, error } = await writer(request, body.partnerId);
    if (error) return error;
    if (!canPost) return bad(NOT_OPEN, 403);
    const read = await readFields(profile, kind, body);
    if ("error" in read) return bad(read.error);
    const now = new Date().toISOString();
    const post: PartnerPost = { id: randomUUID(), partner_id: profile.id, kind, ...read.fields, status: "pending", created_at: now, updated_at: now };
    await savePartnerPost(post);
    return NextResponse.json({ post, message: "등록 요청을 받았습니다. 관리자 검수 후 공개됩니다." }, { status: 201 });
  } catch (error) {
    return bad(error instanceof Error ? error.message : "콘텐츠를 저장하지 못했습니다.", 503);
  }
}

/** 본인 게시물 관리: { action: "edit", ...내용 } 수정 후 다시 검수 / { status: "archived" } 노출 중지 */
export async function PATCH(request: NextRequest) {
  if (!partnerStoreConfigured()) return bad("지금은 저장소에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.", 503);
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad("요청 형식을 확인해 주세요."); }
  const editing = body.action === "edit";
  if (typeof body.postId !== "string" || !/^[0-9a-f-]{36}$/.test(body.postId) || (!editing && body.status !== "archived")) return bad("게시물 요청 정보가 올바르지 않습니다.");
  try {
    const { profile, canPost, error } = await writer(request, body.partnerId);
    if (error) return error;
    const post = await getPartnerPost(body.postId);
    if (!post || post.partner_id !== profile.id) return bad("게시물을 찾을 수 없습니다.", 404);
    if (editing) {
      if (!canPost) return bad(NOT_OPEN, 403);
      const read = await readFields(profile, post.kind, body);
      if ("error" in read) return bad(read.error);
      Object.assign(post, read.fields, { status: "pending", review_note: null });
    } else post.status = "archived";
    post.updated_at = new Date().toISOString();
    await savePartnerPost(post);
    return NextResponse.json({ ok: true, post, message: editing ? "수정한 내용을 받았습니다. 관리자 검수 후 다시 공개됩니다." : "노출을 중지했습니다." });
  } catch (error) {
    return bad(error instanceof Error ? error.message : "게시물을 저장하지 못했습니다.", 503);
  }
}
