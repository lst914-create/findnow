"use client";

// 토스페이먼츠 결제창(v2 SDK)을 여는 브라우저 쪽 도우미.
// 주문(금액·주문번호)은 서버가 만들고, 결제 후에는 /membership/payment/success 에서 서버가 승인한다.

export type CheckoutMethod = "CARD" | "MOBILE_PHONE" | "VIRTUAL_ACCOUNT" | "TRANSFER";
export const CHECKOUT_METHODS: { value: CheckoutMethod; label: string; hint: string }[] = [
  { value: "CARD", label: "신용·체크카드", hint: "카카오페이 등 간편결제 포함" },
  { value: "MOBILE_PHONE", label: "휴대폰", hint: "통신요금과 함께 청구" },
  { value: "VIRTUAL_ACCOUNT", label: "가상계좌", hint: "발급 계좌로 72시간 안에 입금" },
  { value: "TRANSFER", label: "계좌이체", hint: "내 계좌에서 바로 이체" },
];

/** 신청 직후 결제창으로 넘어가도 회원 ID·이용 키를 결제 완료 화면에서 다시 보여 주려고 잠시 보관한다. */
export const ISSUED_STORAGE_KEY = "findnow_issued_member";

const SDK_URL = "https://js.tosspayments.com/v2/standard";
let sdkPromise: Promise<void> | null = null;
function loadSdk() {
  if ((window as any).TossPayments) return Promise.resolve();
  sdkPromise ||= new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SDK_URL;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => { sdkPromise = null; reject(new Error("결제 모듈을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.")); };
    document.head.appendChild(script);
  });
  return sdkPromise;
}

export async function checkoutEnabled() {
  try {
    const response = await fetch("/api/membership/payment/order", { cache: "no-store" });
    return Boolean((await response.json())?.enabled);
  } catch { return false; }
}

/** 이 브라우저에 연결된 멤버십의 결제창을 연다. 사용자가 창을 닫으면 Error를 던진다. */
export async function startCheckout(method: CheckoutMethod, cycle?: "monthly" | "yearly") {
  const response = await fetch("/api/membership/payment/order", {
    method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify({ method, cycle }),
  });
  const order = await response.json();
  if (!response.ok) throw new Error(order.error || "결제를 시작하지 못했습니다.");
  await loadSdk();

  const payment = (window as any).TossPayments(order.clientKey).payment({ customerKey: order.customerKey });
  const origin = window.location.origin;
  const request: Record<string, unknown> = {
    method,
    amount: { currency: "KRW", value: order.amount },
    orderId: order.orderId,
    orderName: order.orderName,
    successUrl: `${origin}/membership/payment/success`,
    failUrl: `${origin}/membership/payment`,
    customerName: order.customerName,
    customerEmail: order.customerEmail,
    customerMobilePhone: order.customerMobilePhone,
  };
  if (method === "CARD") request.card = { useEscrow: false, flowMode: "DEFAULT", useCardPoint: false, useAppCardOnly: false };
  if (method === "VIRTUAL_ACCOUNT") request.virtualAccount = { cashReceipt: { type: "소득공제" }, useEscrow: false, validHours: 72 };
  if (method === "TRANSFER") request.transfer = { cashReceipt: { type: "소득공제" }, useEscrow: false };
  try {
    await payment.requestPayment(request);
  } catch (error: any) {
    // PC에서 결제창을 닫으면 여기로 온다 (모바일은 failUrl로 이동)
    throw new Error(error?.code === "USER_CANCEL" || error?.code === "PAY_PROCESS_CANCELED" ? "결제를 취소했어요." : error?.message || "결제를 진행하지 못했습니다.");
  }
}

export function MethodPicker({ value, onChange, dark = false }: { value: CheckoutMethod; onChange: (method: CheckoutMethod) => void; dark?: boolean }) {
  return (
    <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="결제 수단">
      {CHECKOUT_METHODS.map((m) => {
        const on = value === m.value;
        const tone = dark
          ? on ? "border-amber-400 bg-amber-400/10 text-white" : "border-slate-700 text-slate-300"
          : on ? "border-indigo-500 bg-indigo-50 text-slate-900" : "border-slate-200 text-slate-700";
        return (
          <button key={m.value} type="button" role="radio" aria-checked={on} onClick={() => onChange(m.value)} className={`min-w-0 rounded-xl border px-3 py-2.5 text-left ${tone}`}>
            <b className="block text-sm">{m.label}</b>
            <span className={`block text-[11px] ${dark ? "text-slate-400" : "text-slate-500"}`}>{m.hint}</span>
          </button>
        );
      })}
    </div>
  );
}
