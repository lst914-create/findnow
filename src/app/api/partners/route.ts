import { randomBytes, randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { fetchKakaoCoordinate } from "@/lib/kakaoLocalApi";
import { authenticatePartner, findDuplicatePartner, getPartnerProfile, hashPartnerSecret, listPartnerEventsSince, listPartnerPosts, listPartnerProfiles, partnerStoreConfigured, safePartnerOwnerProfile, safePartnerProfile, savePartnerProfile, type PartnerProfile, partnerMembershipLive } from "@/lib/partnerStore";

export async function GET(request: NextRequest) {
  if (!partnerStoreConfigured()) return NextResponse.json({ error: "Cloudflare R2 저장소 설정이 없습니다." }, { status: 503 });
  const id = request.nextUrl.searchParams.get("id");
  const secret = request.headers.get("x-partner-secret");
  try {
    if (id && secret) {
      const profile = await getPartnerProfile(id);
      if (!profile || profile.manager_secret_hash !== hashPartnerSecret(secret)) return NextResponse.json({ error: "파트너 인증 정보를 확인해 주세요." }, { status: 401 });
      const [posts, events] = await Promise.all([listPartnerPosts(), listPartnerEventsSince(31)]);
      const threshold = Date.now() - 30 * 86400000;
      const recent = events.filter((event) => event.partner_id === id && Date.parse(event.occurred_at) >= threshold);
      return NextResponse.json({
        profile: safePartnerOwnerProfile(profile), live: profile.status === "approved" && partnerMembershipLive(profile), posts: posts.filter((post) => post.partner_id === id).sort((a, b) => b.created_at.localeCompare(a.created_at)),
        stats: { views: recent.filter((e) => e.event_type === "view").length, clicks: recent.filter((e) => e.event_type === "click").length, leads: recent.filter((e) => e.event_type === "lead").length },
      });
    }
    const role = request.nextUrl.searchParams.get("role");
    if (role !== "realtor" && role !== "business") return NextResponse.json({ error: "role must be realtor or business" }, { status: 400 });
    const region = request.nextUrl.searchParams.get("region")?.trim().toLocaleLowerCase();
    const profiles = (await listPartnerProfiles()).filter((profile) => profile.role === role && profile.status === "approved" && partnerMembershipLive(profile) && profile.public_contact && (!region || profile.region.toLocaleLowerCase().includes(region)));
    const ids = new Set(profiles.map((profile) => profile.id));
    const now = Date.now();
    const posts = (await listPartnerPosts()).filter((post) => ids.has(post.partner_id) && post.status === "approved" && (!post.ends_at || Date.parse(post.ends_at) > now));
    return NextResponse.json({ partners: profiles.map((profile) => ({ ...safePartnerProfile(profile), phone: profile.phone })), posts });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "파트너 자료를 불러오지 못했습니다." }, { status: 503 });
  }
}

export async function POST(request: NextRequest) {
  if (!partnerStoreConfigured()) return NextResponse.json({ error: "Cloudflare R2 저장소 설정이 없습니다." }, { status: 503 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "요청 형식을 확인해 주세요." }, { status: 400 }); }
  const role = body.role;
  const required = ["displayName", "ownerName", "email", "phone", "region", "tagline"];
  if ((role !== "realtor" && role !== "business") || required.some((key) => typeof body[key] !== "string" || !(body[key] as string).trim()) || body.publicContact !== true) {
    return NextResponse.json({ error: "유형, 상호, 담당자, 이메일, 연락처, 활동 지역, 소개, 공개 동의를 확인해 주세요." }, { status: 400 });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(body.email))) return NextResponse.json({ error: "이메일 주소 형식을 확인해 주세요." }, { status: 400 });
  if (role === "realtor" && (typeof body.licenseNumber !== "string" || !body.licenseNumber.trim())) return NextResponse.json({ error: "중개사무소 등록번호를 입력해 주세요." }, { status: 400 });
  if (role === "business" && (typeof body.businessNumber !== "string" || !body.businessNumber.trim())) return NextResponse.json({ error: "사업자등록번호를 입력해 주세요." }, { status: 400 });
  const id = randomUUID();
  const secret = randomBytes(32).toString("base64url");
  const timestamp = new Date().toISOString();
  const profile = {
    id, role: role as PartnerProfile["role"],
    display_name: String(body.displayName).trim().slice(0, 120), owner_name: String(body.ownerName).trim().slice(0, 80),
    email: String(body.email).trim().slice(0, 200), phone: String(body.phone).trim().slice(0, 40), region: String(body.region).trim().slice(0, 120),
    address: typeof body.address === "string" ? body.address.trim().slice(0, 200) : null,
    category: typeof body.category === "string" ? body.category.slice(0, 60) : null,
    license_number: typeof body.licenseNumber === "string" ? body.licenseNumber.trim().slice(0, 80) : null,
    business_number: typeof body.businessNumber === "string" ? body.businessNumber.trim().slice(0, 40) : null,
    tagline: String(body.tagline).trim().slice(0, 500), manager_secret_hash: hashPartnerSecret(secret), public_contact: true,
    status: "pending" as const, membership_status: "inactive" as const, verified: false, reviewed_at: null, created_at: timestamp, updated_at: timestamp,
  };
  try {
    const existing = findDuplicatePartner(await listPartnerProfiles(), profile);
    if (existing) {
      const shortId = `${existing.id.slice(0, 8)}…${existing.id.slice(-4)}`;
      const state = existing.status === "pending" ? "검수 대기 중" : existing.status === "approved" ? "승인된" : "이용 정지된";
      return NextResponse.json({
        error: `같은 ${role === "realtor" ? "중개사무소 등록번호" : "사업자등록번호"} 또는 같은 이메일·상호로 ${state} 신청이 이미 있습니다 (신청 ID ${shortId}). 새로 신청하지 말고 위의 '기존 파트너 신청 불러오기'에 그때 받은 신청 ID와 관리 비밀번호를 넣어 주세요. 관리 비밀번호를 잃어버렸다면 고객센터로 재발급을 요청해 주세요.`,
        duplicate: true,
      }, { status: 409 });
    }
    await savePartnerProfile(profile);
    return NextResponse.json({ id, status: profile.status, managementSecret: secret, message: "신청이 접수됐습니다. 관리용 복구 정보를 보관해 주세요. 관리자 검수 전에는 공개되지 않습니다." }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "신청을 저장하지 못했습니다." }, { status: 503 });
  }
}

// 파트너 본인 정보 수정: 지도 브랜드 핀(주소 → 좌표, 약력·커리큘럼·메뉴판), 소개 문구, 공개 연락처.
export async function PATCH(request: NextRequest) {
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "요청 형식을 확인해 주세요." }, { status: 400 }); }
  const profile = await authenticatePartner(body.partnerId, request.headers.get("x-partner-secret"));
  if (!profile) return NextResponse.json({ error: "파트너 관리 인증을 확인해 주세요." }, { status: 401 });
  const t = (key: string, max: number) => (typeof body[key] === "string" ? (body[key] as string).trim().slice(0, max) : undefined);
  const address = t("address", 200);
  if (address !== undefined && address !== profile.address) {
    profile.address = address || null;
    profile.lat = null; profile.lng = null;
    if (address) {
      const coord = await fetchKakaoCoordinate(address, profile.region).catch(() => null);
      if (!coord) return NextResponse.json({ error: "주소로 지도 위치를 찾지 못했습니다. 도로명 주소로 다시 입력해 주세요." }, { status: 400 });
      profile.lat = coord.lat; profile.lng = coord.lng;
    }
  }
  if (profile.role === "business") {
    const pinTitle = t("pinTitle", 60), pinDetails = t("pinDetails", 3000);
    if (pinTitle !== undefined) profile.pin_title = pinTitle || null;
    if (pinDetails !== undefined) profile.pin_details = pinDetails || null;
  }
  const tagline = t("tagline", 500);
  if (tagline) profile.tagline = tagline;
  profile.updated_at = new Date().toISOString();
  await savePartnerProfile(profile);
  return NextResponse.json({ profile: safePartnerOwnerProfile(profile) });
}
