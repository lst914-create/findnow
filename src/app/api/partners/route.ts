import { NextRequest, NextResponse } from "next/server";
import { isTestViewer } from "@/lib/memberSession";
import { fetchKakaoCoordinate } from "@/lib/kakaoLocalApi";
import { authenticatePartner, buildPartnerApplication, duplicatePartnerMessage, findDuplicatePartner, getPartnerProfile, hashPartnerPassword, verifyPartnerPassword, partnerPasswordProblem, partnerSecretMatches, listPartnerEventsSince, listPartnerPosts, listPartnerProfiles, partnerStoreConfigured, claimLegacyPartners, safePartnerOwnerProfile, safePartnerProfile, savePartnerProfile, partnerMembershipLive, isPublicPartner } from "@/lib/partnerStore";

export async function GET(request: NextRequest) {
  if (!partnerStoreConfigured()) return NextResponse.json({ error: "지금은 저장소에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요." }, { status: 503 });
  const id = request.nextUrl.searchParams.get("id");
  const secret = request.headers.get("x-partner-secret");
  try {
    if (id && secret) {
      const profile = await getPartnerProfile(id);
      if (!profile || !partnerSecretMatches(profile, secret)) return NextResponse.json({ error: "파트너 인증 정보를 확인해 주세요." }, { status: 401 });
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
    const testViewer = await isTestViewer(request);
    const profiles = (await listPartnerProfiles()).filter((profile) => profile.role === role && profile.status === "approved" && partnerMembershipLive(profile) && isPublicPartner(profile, testViewer) && (!region || profile.region.toLocaleLowerCase().includes(region)));
    const ids = new Set(profiles.map((profile) => profile.id));
    const now = Date.now();
    const posts = (await listPartnerPosts()).filter((post) => ids.has(post.partner_id) && post.status === "approved" && (!post.ends_at || Date.parse(post.ends_at) > now));
    // 공개 목록만 CDN에 5분 둔다 (파트너 본인용 응답은 위에서 따로 돌려주므로 캐시되지 않는다).
    return NextResponse.json({ partners: profiles.map((profile) => ({ ...safePartnerProfile(profile), phone: profile.phone })), posts: posts.map(({ review_note: _note, ...post }) => { void _note; return post; }) }, {
      headers: { "Cache-Control": testViewer ? "private, no-store" : "public, max-age=60, s-maxage=300, stale-while-revalidate=3600" },
    });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "파트너 자료를 불러오지 못했습니다." }, { status: 503 });
  }
}

export async function POST(request: NextRequest) {
  if (!partnerStoreConfigured()) return NextResponse.json({ error: "지금은 저장소에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요." }, { status: 503 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "요청 형식을 확인해 주세요." }, { status: 400 }); }
  const built = buildPartnerApplication(body, body.role);
  if ("error" in built) return NextResponse.json({ error: built.error }, { status: 400 });
  const { profile, secret } = built;
  const id = profile.id;
  try {
    const existing = findDuplicatePartner(await listPartnerProfiles(), profile);
    if (existing) return NextResponse.json({ error: duplicatePartnerMessage(existing), duplicate: true }, { status: 409 });
    await savePartnerProfile(profile);
    await claimLegacyPartners(profile).catch(() => undefined);
    return NextResponse.json({ id, status: profile.status, managementSecret: secret, message: "신청이 접수됐습니다. 운영자 검수 후 승인되면 이 화면에서 결과를 볼 수 있어요. 다른 기기에서는 이메일과 비밀번호로 로그인하세요." }, { status: 201 });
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
  // 예전 신청(비밀번호 없음)은 로그인된 기기에서 비밀번호를 정할 수 있다. 이미 있으면 현재 비밀번호가 필요하다.
  if (body.newPassword !== undefined) {
    const problem = partnerPasswordProblem(body.newPassword);
    if (problem) return NextResponse.json({ error: problem }, { status: 400 });
    if (profile.login_password_hash && !verifyPartnerPassword(profile.login_password_hash, String(body.currentPassword ?? ""))) return NextResponse.json({ error: "현재 비밀번호가 맞지 않습니다." }, { status: 401 });
    profile.login_password_hash = hashPartnerPassword(String(body.newPassword));
    profile.updated_at = new Date().toISOString();
    await savePartnerProfile(profile);
    return NextResponse.json({ profile: safePartnerOwnerProfile(profile) });
  }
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
  const phone = t("phone", 40), region = t("region", 120);
  if (phone !== undefined) {
    if (!/^\d{8,12}$/.test(phone.replace(/[-\s()]/g, ""))) return NextResponse.json({ error: "연락처를 확인해 주세요." }, { status: 400 });
    profile.phone = phone;
  }
  if (region !== undefined) {
    if (!region) return NextResponse.json({ error: "활동 지역을 입력해 주세요." }, { status: 400 });
    profile.region = region;
  }
  const tagline = t("tagline", 500);
  if (tagline) profile.tagline = tagline;
  profile.updated_at = new Date().toISOString();
  await savePartnerProfile(profile);
  return NextResponse.json({ profile: safePartnerOwnerProfile(profile) });
}
