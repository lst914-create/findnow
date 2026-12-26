import { NextRequest, NextResponse } from "next/server";
import { settleVisit, visitIdFromOrderId } from "@/lib/fieldVisitPayment";
import { getFieldVisit } from "@/lib/fieldVisitStore";
import { confirmTossPayment, getTossPaymentByOrderId, tossConfigured, TossError } from "@/lib/tossPayments";

export const dynamic = "force-dynamic";
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/** 결제창에서 돌아온 결제를 승인한다. 요청서가 이미 취소·삭제됐으면 승인하지 않으므로 돈이 빠져나가지 않는다. */
export async function POST(request: NextRequest) {
  if (!tossConfigured()) return fail("지금은 온라인 결제를 이용할 수 없습니다. 고객센터로 문의해 주세요.", 503);
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const paymentKey = typeof body?.paymentKey === "string" ? body.paymentKey.slice(0, 200) : "";
  const orderId = typeof body?.orderId === "string" ? body.orderId : "";
  const amount = Number(body?.amount);
  const visitId = visitIdFromOrderId(orderId);
  if (!paymentKey || !visitId || !Number.isFinite(amount)) return fail("결제 정보가 올바르지 않습니다.", 400);
  const visit = await getFieldVisit(visitId);
  if (!visit?.payment || visit.payment.order_id !== orderId) return fail("요청서를 찾지 못했습니다. 결제된 금액은 없어요.", 404);
  if (visit.payment.amount !== amount) return fail("결제 금액이 주문 금액과 다릅니다.", 400);
  if (visit.status === "canceled") return fail("취소한 요청이라 결제하지 않았어요.", 409);
  try {
    if (visit.payment.status !== "paid") {
      let payment;
      try {
        payment = await confirmTossPayment(paymentKey, orderId, amount);
      } catch (error) {
        if (error instanceof TossError && error.code === "ALREADY_PROCESSED_PAYMENT") payment = await getTossPaymentByOrderId(orderId);
        else throw error;
      }
      await settleVisit(visit, payment);
    }
    return NextResponse.json({ status: visit.payment?.status ?? "failed", amount, virtualAccount: visit.payment?.virtual_account ?? null }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "결제를 승인하지 못했습니다." }, { status: error instanceof TossError && error.status < 500 ? 400 : 502 });
  }
}
