import { NextRequest, NextResponse } from "next/server";
import { PLAN_PRICES } from "@/lib/entitlements";
import { accountFromRequest } from "@/lib/accountStore";
import { getMember, getMemberForAccount, MEMBER_COOKIE, memberIdFromToken, memberStatus, memberStoreConfigured, saveMember } from "@/lib/memberStore";
import { isCheckoutMethod, newOrderId, tossClientKey, tossTakesRealMoney } from "@/lib/tossPayments";

// 결제창을 열 수 있는지 (운영 서버에서는 라이브 키가 있어야 한다. 테스트 키는 돈을 내지 않아도 승인된다). 신청 창이 결제 수단 선택을 보여 줄지 정할 때 쓴다.
export async function GET() {
  return NextResponse.json({ enabled: tossTakesRealMoney() && memberStoreConfigured() }, { headers: { "Cache-Control": "no-store" } });
}

// 이 브라우저에 연결된 회원의 결제 주문을 만든다. 금액은 서버가 요금표에서 정하고, 주문은 회원 기록에 남긴다.
export async function POST(request: NextRequest) {
  if (!tossTakesRealMoney() || !memberStoreConfigured()) return NextResponse.json({ error: "지금은 새 유료 멤버십 결제를 받지 않고 있어요." }, { status: 503 });
  let body: Record<string, unknown> = {};
  try { body = await request.json(); } catch { /* 빈 요청이면 기본값 */ }
  if (!isCheckoutMethod(body.method)) return NextResponse.json({ error: "결제 수단을 선택해 주세요." }, { status: 400 });

  // 이 브라우저에서 방금 신청한 멤버십, 없으면 로그인한 계정에 연결된 멤버십 (다른 기기에서 결제할 때)
  const memberId = await memberIdFromToken(request.cookies.get(MEMBER_COOKIE)?.value).catch(() => null);
  let record = memberId ? await getMember(memberId).catch(() => null) : null;
  if (!record) {
    const account = await accountFromRequest(request).catch(() => null);
    record = account ? await getMemberForAccount(account.id).catch(() => null) : null;
  }
  if (!record) return NextResponse.json({ error: "멤버십 신청 정보를 찾지 못했습니다. 다시 신청해 주세요." }, { status: 401 });
  if (memberStatus(record) === "suspended") return NextResponse.json({ error: "이용이 정지된 멤버십입니다. 고객센터로 문의해 주세요." }, { status: 403 });

  const cycle = body.cycle === "monthly" || body.cycle === "yearly" ? body.cycle : record.cycle;
  const price = PLAN_PRICES[record.plan];
  const order = { order_id: newOrderId(record.id), amount: price[cycle], cycle, method: body.method, created_at: new Date().toISOString(), status: "ready" as const };
  record.cycle = cycle;
  record.pending_order = order;
  await saveMember(record);

  const phone = record.phone.replace(/\D/g, "");
  return NextResponse.json({
    clientKey: tossClientKey(),
    customerKey: record.id,
    orderId: order.order_id,
    orderName: `찾아줘 ${price.label} ${cycle === "yearly" ? "연간" : "월간"}`,
    amount: order.amount,
    method: order.method,
    customerName: record.name || undefined,
    customerEmail: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(record.email) ? record.email : undefined,
    customerMobilePhone: phone.length >= 8 && phone.length <= 15 ? phone : undefined,
  }, { headers: { "Cache-Control": "no-store" } });
}
