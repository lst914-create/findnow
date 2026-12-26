import { NextRequest, NextResponse } from "next/server";
import { dropUnpaidOrder, newVisitOrder } from "@/lib/fieldVisitPayment";
import { ownFieldVisit, saveFieldVisit } from "@/lib/fieldVisitStore";
import { visitTier } from "@/lib/fieldVisitTypes";
import { isR2TransactionArchiveConfigured } from "@/lib/r2TransactionArchive";
import { isCheckoutMethod, tossClientKey, tossTakesRealMoney } from "@/lib/tossPayments";

export const dynamic = "force-dynamic";
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/** 내 요청서(?id=)의 결제 주문을 만든다. 금액은 서버가 상품표에서 정한다. */
export async function POST(request: NextRequest) {
  if (!tossTakesRealMoney() || !isR2TransactionArchiveConfigured()) return fail("지금은 온라인 결제를 이용할 수 없습니다. 고객센터로 문의해 주세요.", 503);
  const body = (await request.json().catch(() => null)) as { method?: unknown } | null;
  const method = body?.method;
  if (!isCheckoutMethod(method)) return fail("결제 수단을 선택해 주세요.", 400);
  const visit = await ownFieldVisit(request);
  if (!visit) return fail("요청서를 찾을 수 없습니다.", 404);
  if (visit.status !== "unpaid") return fail("이미 결제했거나 취소한 요청입니다.", 409);
  try {
    await dropUnpaidOrder(visit);
  } catch {
    return fail("이전 결제를 정리하지 못했어요. 잠시 뒤 다시 시도해 주세요.", 502);
  }
  if (visit.payment?.status === "paid") return fail("이미 결제가 끝난 요청입니다. 화면을 새로 고쳐 주세요.", 409);
  const order = newVisitOrder(visit, method);
  visit.payment = order;
  await saveFieldVisit(visit);
  return NextResponse.json({
    clientKey: tossClientKey(), customerKey: visit.id, orderId: order.order_id,
    orderName: `찾아줘 임장 요청 (${visitTier(visit).label})`, amount: order.amount,
    customerName: visit.name, customerMobilePhone: visit.contact.replace(/\D/g, ""),
  }, { headers: { "Cache-Control": "no-store" } });
}
