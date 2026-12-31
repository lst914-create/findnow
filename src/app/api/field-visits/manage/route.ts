import { NextRequest, NextResponse } from "next/server";
import { deskVisit, getFieldVisit, listFieldVisits, saveFieldVisit } from "@/lib/fieldVisitStore";
import { REPORT_SECTIONS, visitTier, type VisitReport } from "@/lib/fieldVisitTypes";
import { authenticatePartner, isPartnerPhotoRef, PARTNER_PHOTO_LIMIT, partnerMembershipLive, partnerStoreConfigured } from "@/lib/partnerStore";

export const dynamic = "force-dynamic";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

async function realtor(request: NextRequest, partnerId: unknown) {
  const profile = await authenticatePartner(partnerId, request.headers.get("x-partner-secret"));
  return profile && profile.role === "realtor" && profile.status === "approved" ? profile : null;
}

/** 승인된 공인중개사에게 기다리는 요청과 내가 맡은 요청을 보여 준다. */
export async function GET(request: NextRequest) {
  if (!partnerStoreConfigured()) return fail("지금은 저장소에 연결할 수 없습니다.", 503);
  const partner = await realtor(request, request.nextUrl.searchParams.get("partnerId"));
  if (!partner) return fail("승인된 공인중개사만 볼 수 있습니다.", 403);
  const visits = (await listFieldVisits())
    .filter((v) => v.status === "open" || v.partner_id === partner.id)
    .map((v) => deskVisit(v, partner.id));
  return NextResponse.json({ visits, region: partner.region }, { headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(request: NextRequest) {
  if (!partnerStoreConfigured()) return fail("지금은 저장소에 연결할 수 없습니다.", 503);
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return fail("요청 형식을 확인해 주세요.", 400);
  const partner = await realtor(request, body.partnerId);
  if (!partner) return fail("승인된 공인중개사만 이용할 수 있습니다.", 403);
  if (!partnerMembershipLive(partner)) return fail("유료 이용 기간에만 임장 요청을 맡을 수 있습니다.", 403);
  const visit = await getFieldVisit(String(body.visitId || ""));
  if (!visit) return fail("요청서를 찾을 수 없습니다. 요청자가 삭제했을 수 있어요.", 404);

  if (body.action === "accept") {
    if (partner.is_test) return fail("테스트 계정은 실제 고객의 임장 요청을 맡을 수 없습니다.", 403);
    if (visit.status !== "open") return fail("다른 중개사가 먼저 맡았거나 취소된 요청입니다.", 409);
    Object.assign(visit, { status: "accepted", partner_id: partner.id, partner_name: partner.display_name, partner_phone: partner.phone, accepted_at: new Date().toISOString() });
    await saveFieldVisit(visit);
    // 두 중개사가 동시에 눌렀으면 마지막에 저장된 한 명만 맡는다. 연락처를 주기 전에 다시 확인한다.
    await new Promise((resolve) => setTimeout(resolve, 1200));
    const saved = await getFieldVisit(visit.id);
    if (saved?.partner_id !== partner.id || saved.status !== "accepted") return fail("다른 중개사가 먼저 맡았거나 요청이 취소됐습니다.", 409);
    return NextResponse.json({ visit: deskVisit(saved, partner.id) });
  }

  if (visit.partner_id !== partner.id) return fail("내가 맡은 요청이 아닙니다.", 403);
  if (visit.status !== "accepted" && !(body.action === "report" && visit.status === "reported")) return fail("진행 중인 요청이 아닙니다.", 409);

  if (body.action === "release") {
    Object.assign(visit, { status: "open", partner_id: null, partner_name: null, partner_phone: null, accepted_at: null });
    await saveFieldVisit(visit);
    return NextResponse.json({ ok: true });
  }

  if (body.action === "report") {
    const input = (body.sections && typeof body.sections === "object" ? body.sections : {}) as Record<string, unknown>;
    const sections: VisitReport["sections"] = {};
    for (const { key } of REPORT_SECTIONS) {
      const value = typeof input[key] === "string" ? (input[key] as string).trim().slice(0, 3000) : "";
      if (value) sections[key] = value;
    }
    const { required, minPhotos } = visitTier(visit);
    const missing = REPORT_SECTIONS.filter((s) => required.includes(s.key) && !sections[s.key]).map((s) => s.label);
    if (missing.length) return fail(`${missing.join(", ")}을(를) 적어 주세요.`, 400);
    const photos = Array.isArray(body.photos) ? [...new Set((body.photos as unknown[]).filter((p): p is string => isPartnerPhotoRef(p, partner.id)))].slice(0, PARTNER_PHOTO_LIMIT) : [];
    if (photos.length < minPhotos) return fail(`현장 사진을 ${minPhotos}장 이상 올려 주세요.`, 400);
    const visitedOn = String(body.visitedOn || "");
    const today = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(visitedOn) || visitedOn > today) return fail("실제로 방문한 날짜를 골라 주세요.", 400);
    visit.report = { visited_on: visitedOn, photos, sections, submitted_at: new Date().toISOString() };
    visit.status = "reported";
    await saveFieldVisit(visit);
    return NextResponse.json({ visit: deskVisit(visit, partner.id) });
  }
  return fail("처리할 수 없는 요청입니다.", 400);
}
