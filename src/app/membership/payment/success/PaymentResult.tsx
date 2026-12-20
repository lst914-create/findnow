"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { setMembership, type Membership } from "@/lib/membershipClient";
import { ISSUED_STORAGE_KEY } from "@/lib/tossCheckout";

type Order = NonNullable<Membership["pending_order"]>;
type Issued = { memberId: string; accessKey: string };

const fmtDate = (iso: string | null | undefined) => {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

export default function PaymentResult() {
  const params = useSearchParams();
  const [state, setState] = useState<{ order?: Order; member?: Membership; error?: string } | null>(null);
  const [issued, setIssued] = useState<Issued | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    try {
      const saved = sessionStorage.getItem(ISSUED_STORAGE_KEY);
      if (saved) setIssued(JSON.parse(saved));
    } catch { /* 보관된 키 없음 */ }
    const body = { paymentKey: params.get("paymentKey"), orderId: params.get("orderId"), amount: Number(params.get("amount")) };
    fetch("/api/membership/payment/confirm", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "결제를 확인하지 못했습니다.");
        setMembership(data.member as Membership);
        setState({ order: data.order, member: data.member });
      })
      .catch((error) => setState({ error: error instanceof Error ? error.message : "결제를 확인하지 못했습니다." }));
  }, [params]);

  const forgetIssued = () => { try { sessionStorage.removeItem(ISSUED_STORAGE_KEY); } catch { /* 무시 */ } };
  const partner = state?.member && state.member.plan !== "premium";
  const centerHref = state?.member?.plan === "realtor" ? "/dashboard/realtor" : "/dashboard/merchant";

  return (
    <div className="mx-auto max-w-lg space-y-4">
      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        {!state ? (
          <p className="text-center text-sm text-slate-500">결제를 확인하고 있어요… 창을 닫지 말아 주세요.</p>
        ) : state.error ? (
          <>
            <p className="text-xs font-bold text-rose-600">결제 확인 실패</p>
            <h1 className="mt-1 text-xl font-black text-slate-900">결제를 완료하지 못했어요</h1>
            <p className="mt-3 text-sm text-slate-600">{state.error}</p>
            <p className="mt-2 text-xs text-slate-500">카드사 승인 후 실패했다면 결제는 자동으로 취소돼요. 같은 문제가 계속되면 고객센터로 알려 주세요.</p>
            <Link href="/membership/payment" className="mt-5 block rounded-xl bg-indigo-600 py-3 text-center font-black text-white">다시 결제하기</Link>
          </>
        ) : state.order?.status === "waiting_deposit" && state.order.virtual_account ? (
          <>
            <p className="text-xs font-bold text-amber-600">가상계좌 발급 완료</p>
            <h1 className="mt-1 text-xl font-black text-slate-900">아래 계좌로 입금해 주세요</h1>
            <dl className="mt-4 space-y-2 rounded-2xl bg-amber-50 p-4 text-sm text-slate-800">
              <div className="flex justify-between gap-3"><dt className="text-slate-500">은행</dt><dd className="font-bold">{state.order.virtual_account.bank}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-slate-500">계좌번호</dt><dd className="break-all text-right font-mono font-bold">{state.order.virtual_account.account_number}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-slate-500">예금주</dt><dd className="font-bold">{state.order.virtual_account.customer_name || "찾아줘"}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-slate-500">입금액</dt><dd className="font-bold">₩{state.order.amount.toLocaleString()}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-slate-500">입금 기한</dt><dd className="font-bold">{fmtDate(state.order.virtual_account.due_date)}까지</dd></div>
            </dl>
            <button type="button" onClick={() => navigator.clipboard?.writeText(`${state.order!.virtual_account!.bank} ${state.order!.virtual_account!.account_number}`)}
              className="mt-3 w-full rounded-xl bg-slate-100 py-2.5 text-sm font-bold text-slate-700">계좌번호 복사</button>
            <p className="mt-3 text-xs leading-relaxed text-slate-500">입금이 확인되면 자동으로 이용 기간이 시작돼요. 기한이 지나면 계좌가 사라지니 다시 결제해 주세요. 계좌 정보는 마이페이지에서도 다시 볼 수 있어요.</p>
          </>
        ) : (
          <>
            <p className="text-xs font-bold text-emerald-600">결제 완료</p>
            <h1 className="mt-1 text-xl font-black text-slate-900">결제가 완료됐어요</h1>
            <p className="mt-3 text-sm text-slate-700">₩{state.order?.amount.toLocaleString()} ({state.order?.cycle === "yearly" ? "연간" : "월간"})</p>
            {state.member?.period_end && <p className="mt-1 text-sm text-slate-700">이용 기간: <b>{fmtDate(state.member.period_end).slice(0, 10)}</b>까지</p>}
            {partner && <p className="mt-3 rounded-xl bg-sky-50 p-3 text-xs leading-relaxed text-sky-900">파트너 노출은 운영자가 자격을 확인한 뒤 시작돼요. 승인되지 않으면 결제 금액은 환불해 드려요.</p>}
          </>
        )}
      </div>

      {issued && state && !state.error && (
        <div className="rounded-3xl border border-slate-200 bg-white p-5 text-sm shadow-sm">
          <p className="font-black text-slate-900">다른 기기에서 쓰려면 꼭 보관하세요</p>
          <p className="mt-2 break-all font-mono text-xs text-slate-700">회원 ID: {issued.memberId}</p>
          <p className="mt-1 break-all font-mono text-xs text-slate-700">이용 키: {issued.accessKey}</p>
          <p className="mt-2 text-xs text-rose-600">이용 키는 다시 보여드릴 수 없습니다. 이 브라우저는 이미 연결돼 있어요.</p>
          <button type="button" className="mt-3 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-700"
            onClick={() => navigator.clipboard?.writeText(`회원 ID: ${issued.memberId}\n이용 키: ${issued.accessKey}`)}>복사</button>
        </div>
      )}

      {state && !state.error && (
        <div className="grid grid-cols-2 gap-2">
          <Link href="/" onClick={forgetIssued} className="rounded-xl bg-slate-900 py-3 text-center text-sm font-black text-white">홈으로</Link>
          <Link href={partner ? centerHref : "/pricing"} onClick={forgetIssued} className="rounded-xl border border-slate-300 bg-white py-3 text-center text-sm font-black text-slate-800">{partner ? "파트너 센터" : "멤버십 보기"}</Link>
        </div>
      )}
    </div>
  );
}
