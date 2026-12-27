// 토스페이먼츠 결제창(API 개별 연동 키) 서버 쪽 도우미. 키는 환경 변수로만 받는다.
//   TOSS_CLIENT_KEY  = test_ck_… / live_ck_…  (브라우저 결제창용, 서버가 내려준다)
//   TOSS_SECRET_KEY  = test_sk_… / live_sk_…  (승인·조회용, 서버 전용)
// 결제 결과는 브라우저가 보낸 값을 믿지 않고, 항상 시크릿 키로 토스 API에서 다시 확인한다.
import { randomBytes } from "node:crypto";
import { applyRefund, applyPayment, saveMember, type MemberRecord } from "@/lib/memberStore";

const API = "https://api.tosspayments.com/v1/payments";

export type CheckoutMethod = "CARD" | "MOBILE_PHONE" | "VIRTUAL_ACCOUNT" | "TRANSFER";
export const isCheckoutMethod = (value: unknown): value is CheckoutMethod => ["CARD", "MOBILE_PHONE", "VIRTUAL_ACCOUNT", "TRANSFER"].includes(value as string);

export type PendingOrder = {
  order_id: string; amount: number; cycle: MemberRecord["cycle"]; method: CheckoutMethod; created_at: string;
  status: "ready" | "waiting_deposit" | "paid" | "failed";
  refunded_amount?:number;
  payment_key?: string; secret?: string | null; settled_at?: string;
  virtual_account?: { bank: string; account_number: string; due_date: string; customer_name: string } | null;
};

export function tossConfigured() { return Boolean(process.env.TOSS_CLIENT_KEY && process.env.TOSS_SECRET_KEY); }
/**
 * 실제로 돈을 받을 수 있는 상태인지. 테스트 키로는 돈이 들어오지 않아도 결제가 승인되므로,
 * 임장과 유료 멤버십은 운영 서버에서 라이브 키가 있을 때만 결제를 받는다. (개발 서버에서는 테스트 키로 시험할 수 있다)
 */
export const tossTakesRealMoney = () => tossConfigured() && (process.env.NODE_ENV !== "production"
  || (tossClientKey().startsWith("live_") && (process.env.TOSS_SECRET_KEY || "").startsWith("live_")));
export const tossClientKey = () => process.env.TOSS_CLIENT_KEY || "";

/** 주문번호에 회원 ID를 넣어 웹훅만으로 회원 기록을 찾을 수 있게 한다 (36 + 1 + 8 = 45자, 토스 규칙 6~64자·영숫자-_ 충족). */
export const newOrderId = (memberId: string) => `${memberId}_${randomBytes(4).toString("hex")}`;
export function memberIdFromOrderId(orderId: string) {
  const match = /^([0-9a-f-]{36})_[0-9a-f]{8}$/.exec(orderId);
  return match ? match[1] : null;
}

// 토스 은행 코드(2자리) → 이름. 가상계좌를 발급하는 은행 위주.
const BANKS: Record<string, string> = {
  "02": "산업", "03": "IBK기업", "06": "KB국민", "07": "Sh수협", "11": "NH농협", "20": "우리", "27": "씨티", "31": "iM뱅크(대구)",
  "32": "부산", "34": "광주", "35": "제주", "37": "전북", "39": "경남", "45": "새마을금고", "48": "신협", "71": "우체국",
  "81": "하나", "88": "신한", "89": "케이뱅크", "90": "카카오뱅크", "92": "토스뱅크",
};

export const bankName = (code: string) => BANKS[code] || code;

export type TossPayment = {
  paymentKey: string; orderId: string; status: string; method?: string | null; totalAmount: number; approvedAt?: string | null; secret?: string | null;
  virtualAccount?: { accountNumber: string; bankCode: string; dueDate: string; customerName: string } | null;
  cancels?: { cancelAmount: number }[] | null;
};
export class TossError extends Error { constructor(message: string, public code: string, public status: number) { super(message); } }

async function toss<T>(path: string, init?: RequestInit): Promise<T> {
  const auth = Buffer.from(`${process.env.TOSS_SECRET_KEY || ""}:`).toString("base64");
  const response = await fetch(`${API}${path}`, {
    ...init, cache: "no-store", signal: AbortSignal.timeout(20000),
    headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json", ...(init?.headers || {}) },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new TossError(data?.message || `토스페이먼츠 응답 오류 (${response.status})`, data?.code || "UNKNOWN", response.status);
  return data as T;
}
export const confirmTossPayment = (paymentKey: string, orderId: string, amount: number) =>
  toss<TossPayment>("/confirm", { method: "POST", body: JSON.stringify({ paymentKey, orderId, amount }) });
/** 전액 취소. 입금이 끝난 가상계좌는 환불 계좌가 필요해 이 함수로 취소할 수 없다. */
export const cancelTossPayment = (paymentKey: string, cancelReason: string) =>
  toss<TossPayment>(`/${encodeURIComponent(paymentKey)}/cancel`, { method: "POST", body: JSON.stringify({ cancelReason }) });
export const getTossPaymentByOrderId = (orderId: string) => toss<TossPayment>(`/orders/${encodeURIComponent(orderId)}`);

/**
 * 토스에서 확인한 결제 상태를 회원 기록에 반영한다. 승인 직후와 웹훅 양쪽에서 불려도 한 번만 기간을 늘린다.
 * 반환값: 화면에 보여 줄 주문 상태.
 */
export async function settleOrder(record: MemberRecord, payment: TossPayment) {
  const order = record.pending_order;
  if (!order || order.order_id !== payment.orderId) throw new TossError("주문 정보가 맞지 않습니다.", "ORDER_MISMATCH", 400);
  if (payment.totalAmount !== order.amount) throw new TossError("결제 금액이 주문 금액과 다릅니다.", "AMOUNT_MISMATCH", 400);
  if(order.status==="paid" && (payment.status==="CANCELED"||payment.status==="PARTIAL_CANCELED")){
    if(order.payment_key!==payment.paymentKey)throw new TossError("주문 확인 필요","ORDER_MISMATCH",400);
    const canceled=payment.status==="CANCELED"?order.amount:(payment.cancels||[]).reduce((v,c)=>v+c.cancelAmount,0);
    if(!Number.isSafeInteger(canceled)||canceled<=0||canceled>order.amount)throw new TossError("환불액 확인 필요","REFUND_MISMATCH",400);
    const delta=canceled-(order.refunded_amount||0);
    if(delta<=0)return order;
    const lastPaid=record.payments.findLastIndex(p=>p.kind==="payment"&&p.memo.includes(payment.paymentKey));
    if(lastPaid<0||record.payments.slice(lastPaid+1).some(p=>p.kind==="refund"&&!p.memo.startsWith("토스 취소 "+payment.orderId+" ")))
      throw new TossError("수동 환불 내역 확인 필요","REVIEW_REFUND",409);
    applyRefund(record,{amount:delta,method:"토스페이먼츠",memo:"토스 취소 "+payment.orderId+" "+canceled,endNow:false});
    order.refunded_amount=canceled;
    if(canceled===order.amount){
      const paid=record.payments[lastPaid];
      if(record.period_end===paid.period_end){
        record.period_end=paid.period_start;
        if(record.admin_state!=="suspended")record.admin_state="canceled";
      }
    }
    await saveMember(record);
    return order;
  }
  if (order.status === "paid") return order;

  order.payment_key = payment.paymentKey;
  if (payment.secret) order.secret = payment.secret;
  if (payment.status === "DONE") {
    const alreadyRecorded = record.payments.some((p) => p.memo.includes(payment.paymentKey));
    if (!alreadyRecorded) {
      applyPayment(record, {
        amount: payment.totalAmount, method: `토스페이먼츠 ${payment.method || ""}`.trim(), cycle: order.cycle,
        paidAt: payment.approvedAt || new Date().toISOString(), memo: `토스 주문 ${payment.orderId} · paymentKey ${payment.paymentKey}`,
      });
    }
    order.status = "paid";
    order.settled_at = new Date().toISOString();
  } else if (payment.status === "WAITING_FOR_DEPOSIT" && payment.virtualAccount) {
    order.status = "waiting_deposit";
    order.virtual_account = {
      bank: BANKS[payment.virtualAccount.bankCode] || payment.virtualAccount.bankCode,
      account_number: payment.virtualAccount.accountNumber, due_date: payment.virtualAccount.dueDate, customer_name: payment.virtualAccount.customerName,
    };
  } else if (["CANCELED", "ABORTED", "EXPIRED"].includes(payment.status)) {
    order.status = "failed";
  }
  await saveMember(record);
  return order;
}

/** 브라우저에 내려도 되는 주문 정보 (웹훅 검증용 secret, paymentKey 제외) */
export function publicOrder(order: PendingOrder | null | undefined) {
  if (!order) return null;
  return { order_id: order.order_id, amount: order.amount, cycle: order.cycle, method: order.method, status: order.refunded_amount===order.amount?"refunded":order.status, refunded_amount:order.refunded_amount||0, virtual_account: order.virtual_account ?? null };
}
