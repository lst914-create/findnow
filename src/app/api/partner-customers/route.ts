import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { authenticatePartner, CUSTOMER_STAGES, getPartnerCustomers, partnerMembershipLive, savePartnerCustomers, type PartnerCustomer } from "@/lib/partnerStore";

// 중개사 고객 DB: 문의로 자동 등록된 고객 + 직접 추가한 고객의 단계·메모·다음 연락일 관리.
async function auth(request: NextRequest, partnerId: unknown) {
  const profile = await authenticatePartner(partnerId, request.headers.get("x-partner-secret"));
  if (!profile) return { error: NextResponse.json({ error: "파트너 관리 인증을 확인해 주세요." }, { status: 401 }) };
  if (profile.role !== "realtor") return { error: NextResponse.json({ error: "공인중개사 회원 전용 기능입니다." }, { status: 403 }) };
  return { profile };
}

export async function GET(request: NextRequest) {
  const { profile, error } = await auth(request, request.nextUrl.searchParams.get("partnerId"));
  if (error) return error;
  return NextResponse.json({ customers: await getPartnerCustomers(profile.id), stages: CUSTOMER_STAGES, live: partnerMembershipLive(profile) }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "요청 형식을 확인해 주세요." }, { status: 400 }); }
  const { profile, error } = await auth(request, body.partnerId);
  if (error) return error;
  if (!partnerMembershipLive(profile)) return NextResponse.json({ error: "유료 이용 기간이 끝나 고객 DB를 수정할 수 없습니다. (조회는 가능)" }, { status: 403 });
  const customers = await getPartnerCustomers(profile.id);
  const now = new Date().toISOString();
  const t = (key: string, max: number) => (typeof body[key] === "string" ? (body[key] as string).trim().slice(0, max) : undefined);
  if (body.action === "delete") {
    const next = customers.filter((c) => c.id !== body.id);
    await savePartnerCustomers(profile.id, next);
    return NextResponse.json({ customers: next });
  }
  const stage = CUSTOMER_STAGES.includes(body.stage as PartnerCustomer["stage"]) ? (body.stage as PartnerCustomer["stage"]) : undefined;
  const nextAction = t("nextActionAt", 10);
  if (nextAction && !/^\d{4}-\d{2}-\d{2}$/.test(nextAction)) return NextResponse.json({ error: "다음 연락일 형식을 확인해 주세요." }, { status: 400 });
  let customer = typeof body.id === "string" ? customers.find((c) => c.id === body.id) : undefined;
  if (!customer) {
    const name = t("name", 30);
    if (!name) return NextResponse.json({ error: "고객 이름을 입력해 주세요." }, { status: 400 });
    customer = { id: randomUUID(), name, contact: t("contact", 60) || "", source: "manual", thread_id: null, interest: t("interest", 120) || "", stage: stage || "신규", memo: t("memo", 2000) || "", next_action_at: nextAction || null, created_at: now, updated_at: now };
    customers.unshift(customer);
  } else {
    customer.name = t("name", 30) || customer.name;
    customer.contact = t("contact", 60) ?? customer.contact;
    customer.interest = t("interest", 120) ?? customer.interest;
    customer.memo = t("memo", 2000) ?? customer.memo;
    if (stage) customer.stage = stage;
    if (nextAction !== undefined) customer.next_action_at = nextAction || null;
    customer.updated_at = now;
  }
  await savePartnerCustomers(profile.id, customers.slice(0, 5000));
  return NextResponse.json({ customers });
}
