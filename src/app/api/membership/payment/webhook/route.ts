import { NextRequest, NextResponse } from "next/server";
import { getMember, memberStoreConfigured } from "@/lib/memberStore";
import { settleVisit, visitIdFromOrderId } from "@/lib/fieldVisitPayment";
import { getFieldVisit } from "@/lib/fieldVisitStore";
import { getTossPaymentByOrderId, memberIdFromOrderId, settleOrder, tossConfigured, tossTakesRealMoney } from "@/lib/tossPayments";

// 토스페이먼츠 웹훅 (개발자센터 → 웹훅에 이 주소를 등록: https://<도메인>/api/membership/payment/webhook).
//  - DEPOSIT_CALLBACK: 가상계좌 입금·입금 취소 → { orderId, status, secret, ... }
//  - PAYMENT_STATUS_CHANGED: 결제 상태 변경 → { eventType, data: { orderId, ... } }
// 본문은 주문번호를 찾는 데만 쓰고, 실제 상태는 시크릿 키로 토스 API에서 다시 조회해 반영한다 (위조된 요청으로 기간이 열리지 않게).
export async function POST(request: NextRequest) {
  if (!tossConfigured() || !memberStoreConfigured()) return NextResponse.json({ ok: false }, { status: 503 });
  let body: Record<string, any>;
  try { body = await request.json(); } catch { return NextResponse.json({ ok: false }, { status: 400 }); }
  const orderId = String(body?.orderId || body?.data?.orderId || "");
  // 임장 요청 결제도 같은 웹훅 주소로 받는다
  const visitId = visitIdFromOrderId(orderId);
  if (visitId) {
    try {
      const visit = await getFieldVisit(visitId);
      if (visit?.payment?.order_id !== orderId) return NextResponse.json({ ok: true, ignored: true });
      await settleVisit(visit, await getTossPaymentByOrderId(orderId));
      return NextResponse.json({ ok: true, status: visit.status });
    } catch (error) {
      console.warn("[toss webhook]", orderId, error instanceof Error ? error.message : error);
      return NextResponse.json({ ok: false }, { status: 500 });
    }
  }
  const memberId = memberIdFromOrderId(orderId);
  // 우리 주문이 아니면 재전송되지 않도록 200으로 답한다
  if (!memberId) return NextResponse.json({ ok: true, ignored: true });
  // 테스트 키로 만든 결제는 돈이 들어온 것이 아니므로 이용 기간을 열지 않는다
  if (!tossTakesRealMoney()) return NextResponse.json({ ok: true, ignored: true });

  const record = await getMember(memberId).catch(() => null);
  if (!record?.pending_order || record.pending_order.order_id !== orderId) return NextResponse.json({ ok: true, ignored: true });
  try {
    const payment = await getTossPaymentByOrderId(orderId);
    const order = await settleOrder(record, payment);
    return NextResponse.json({ ok: true, status: order.status });
  } catch (error) {
    console.warn("[toss webhook]", orderId, error instanceof Error ? error.message : error);
    // 5xx면 토스가 다시 보내 준다
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
