import { randomBytes } from "node:crypto";
import { saveFieldVisit } from "@/lib/fieldVisitStore";
import { visitTier, type FieldVisit } from "@/lib/fieldVisitTypes";
import { bankName, cancelTossPayment, getTossPaymentByOrderId, TossError, type CheckoutMethod, type TossPayment } from "@/lib/tossPayments";

/** 임장 요청 결제. 결제 상태는 늘 토스에서 다시 조회한 값으로만 바꾼다. */

// "visit_" + 요청서 ID(36) + "_" + 8 = 51자 (토스 주문번호 규칙 6~64자)
export const newVisitOrderId = (visitId: string) => `visit_${visitId}_${randomBytes(4).toString("hex")}`;
export const visitIdFromOrderId = (orderId: string) => /^visit_([0-9a-f-]{36})_[0-9a-f]{8}$/.exec(orderId)?.[1] ?? null;

/** 토스에서 확인한 상태를 요청서에 반영한다. 승인 직후와 웹훅에서 여러 번 불려도 결과가 같다. */
export async function settleVisit(visit: FieldVisit, payment: TossPayment) {
  const order = visit.payment;
  if (!order || order.order_id !== payment.orderId) throw new TossError("주문 정보가 맞지 않습니다.", "ORDER_MISMATCH", 400);
  if (payment.totalAmount !== order.amount) throw new TossError("결제 금액이 주문 금액과 다릅니다.", "AMOUNT_MISMATCH", 400);
  const before = JSON.stringify(visit);

  if (payment.status === "DONE") {
    order.payment_key = payment.paymentKey;
    if (order.status !== "paid") { order.status = "paid"; order.paid_at = payment.approvedAt || new Date().toISOString(); }
    if (visit.status === "unpaid") visit.status = "open";
    else if (visit.status === "canceled" && !order.refund) order.refund = "needed"; // 취소한 뒤 들어온 돈
  } else if (payment.status === "WAITING_FOR_DEPOSIT" && payment.virtualAccount) {
    // 은행 쪽에서 입금이 취소되면 '완료'에서 다시 '입금 대기'로 돌아온다
    if (order.status !== "paid" || visit.status === "open") {
      order.payment_key = payment.paymentKey;
      order.status = "waiting_deposit";
      order.paid_at = null;
      if (visit.status === "open") visit.status = "unpaid";
      order.virtual_account = {
        bank: bankName(payment.virtualAccount.bankCode), account_number: payment.virtualAccount.accountNumber,
        due_date: payment.virtualAccount.dueDate, customer_name: payment.virtualAccount.customerName,
      };
    }
  } else if (payment.status === "CANCELED" || payment.status === "PARTIAL_CANCELED") {
    if (order.status === "paid") {
      const refunded=(payment.cancels||[]).reduce((sum,c)=>sum+c.cancelAmount,0);
      if(refunded>order.amount||refunded<0) throw new TossError("취소 금액 확인 필요","REFUND_MISMATCH",400);
      order.refunded_amount=Math.max(order.refunded_amount||0,payment.status==="CANCELED"?order.amount:refunded);
      order.refund=order.refunded_amount===order.amount?"done":"needed";
      if (payment.status === "CANCELED" && (visit.status === "open" || visit.status === "accepted")) visit.status = "canceled";
    } else visit.payment = null;
  } else if (payment.status === "ABORTED" || payment.status === "EXPIRED") {
    if (order.status !== "paid") visit.payment = null;
  }
  // 바뀐 것이 없으면 저장하지 않는다 (늦게 온 웹훅이 중개사가 맡은 기록을 덮어쓰지 않게)
  if (JSON.stringify(visit) !== before) await saveFieldVisit(visit);
  return visit;
}

/** 토스에 남은 최신 상태를 가져와 맞춘다. 결제창을 열지 않은 주문이면 그대로 둔다. */
export async function syncVisitPayment(visit: FieldVisit) {
  if (!visit.payment) return visit;
  try {
    return await settleVisit(visit, await getTossPaymentByOrderId(visit.payment.order_id));
  } catch (error) {
    if (error instanceof TossError && error.status === 404) return visit;
    throw error;
  }
}

/** 아직 돈을 내지 않은 주문을 거둔다. 발급된 가상계좌는 닫아서 나중에 입금되지 않게 한다. */
export async function dropUnpaidOrder(visit: FieldVisit) {
  await syncVisitPayment(visit);
  if (visit.payment?.status === "paid") return;
  if (visit.payment?.status === "waiting_deposit" && visit.payment.payment_key) {
    await cancelTossPayment(visit.payment.payment_key, "구매자가 입금 전 취소");
  }
  visit.payment = null;
}

/**
 * 취소한 요청의 돈을 전액 돌려준다. 가상계좌(환불 계좌 필요)나 토스가 거절한 결제(예: 달이 바뀐 휴대폰 결제)는
 * '환불 필요'로 남겨 운영자가 처리한다.
 */
export async function refundVisit(visit: FieldVisit, reason: string) {
  const order = visit.payment;
  if (!order || order.status !== "paid" || order.refund === "done") return visit;
  order.refund_note = null;
  try {
    const current = await getTossPaymentByOrderId(order.order_id);
    if (current.status === "CANCELED") return await settleVisit(visit, current);
    if (current.virtualAccount) order.refund_note = "가상계좌 결제: 환불받을 계좌를 확인해야 합니다.";
    else return await settleVisit(visit, await cancelTossPayment(current.paymentKey, reason));
  } catch (error) {
    console.error("[field-visit refund]", order.order_id, error instanceof Error ? error.message : error);
    order.refund_note = error instanceof Error ? error.message : "환불하지 못했습니다.";
  }
  order.refund = "needed";
  await saveFieldVisit(visit);
  return visit;
}

export function newVisitOrder(visit: FieldVisit, method: CheckoutMethod): NonNullable<FieldVisit["payment"]> {
  return { order_id: newVisitOrderId(visit.id), amount: visitTier(visit).price, method, status: "ready", payment_key: null, paid_at: null, virtual_account: null, refund: null, refunded_amount: 0, refund_note: null };
}
