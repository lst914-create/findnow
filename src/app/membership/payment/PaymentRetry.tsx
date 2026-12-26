"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { PLAN_PRICES } from "@/lib/entitlements";
import { useMembership } from "@/lib/membershipClient";
import { checkoutEnabled, MethodPicker, startCheckout, type CheckoutMethod } from "@/lib/tossCheckout";

// 결제창 실패·취소 시 돌아오는 곳(failUrl)이자, 입금 대기 중인 멤버십을 결제하는 곳.
export default function PaymentRetry() {
  const params = useSearchParams();
  const { member, loaded } = useMembership();
  const [method, setMethod] = useState<CheckoutMethod>("CARD");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [online, setOnline] = useState<boolean | null>(null);
  useEffect(() => { void checkoutEnabled().then(setOnline); }, []);
  const failCode = params.get("code");
  const failMessage = params.get("message");
  const order = member?.pending_order;

  async function pay() {
    if (!member) return;
    setBusy(true); setError("");
    try { await startCheckout(method, member.cycle); }
    catch (e) { setError(e instanceof Error ? e.message : "결제를 진행하지 못했습니다."); }
    finally { setBusy(false); }
  }

  return (
    <div className="mx-auto max-w-lg space-y-4">
      {failCode && (
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
          <b>{failCode === "PAY_PROCESS_CANCELED" ? "결제를 취소했어요." : "결제가 완료되지 않았어요."}</b>
          {failCode !== "PAY_PROCESS_CANCELED" && failMessage && <p className="mt-1 text-xs">{failMessage}</p>}
          <p className="mt-1 text-xs text-rose-700">결제된 금액은 없어요.{online && " 아래에서 다시 시도할 수 있어요."}</p>
        </div>
      )}

      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        {!member ? (
          !loaded ? <p className="text-sm text-slate-500">멤버십 정보를 불러오고 있어요…</p> : (
            <>
              <h1 className="text-xl font-black text-slate-900">결제할 멤버십 신청이 없어요</h1>
              <p className="mt-2 text-sm text-slate-600">요금제를 먼저 신청해 주세요. 다른 기기에서 신청했다면 같은 계정으로 로그인하면 이어서 결제할 수 있어요.</p>
              <Link href="/pricing" className="mt-5 block rounded-xl bg-indigo-600 py-3 text-center font-black text-white">요금제 보러 가기</Link>
            </>
          )
        ) : (
          <>
            <p className="text-xs font-bold text-indigo-600">{PLAN_PRICES[member.plan].label}</p>
            <h1 className="mt-1 text-xl font-black text-slate-900">멤버십 결제</h1>
            <p className="mt-2 text-sm text-slate-700">₩{PLAN_PRICES[member.plan][member.cycle].toLocaleString()} ({member.cycle === "yearly" ? "연간" : "월간"})</p>

            {online && order?.status === "waiting_deposit" && order.virtual_account && (
              <div className="mt-4 rounded-2xl bg-amber-50 p-4 text-sm text-slate-800">
                <p className="font-bold text-amber-800">가상계좌 입금을 기다리고 있어요</p>
                <p className="mt-2">{order.virtual_account.bank} <b className="font-mono">{order.virtual_account.account_number}</b></p>
                <p className="mt-1 text-xs text-slate-600">₩{order.amount.toLocaleString()} · {order.virtual_account.due_date.replace("T", " ").slice(0, 16)}까지</p>
                <p className="mt-2 text-xs text-slate-500">다른 수단으로 결제하면 새 주문으로 바뀌고 이 계좌는 쓰지 않아요.</p>
              </div>
            )}

            {online === false ? (
              <p className="mt-5 rounded-xl bg-amber-50 p-4 text-sm leading-relaxed text-amber-900">
                지금은 새 유료 멤버십 결제를 받지 않고 있어요. 이용 중인 멤버십은 기간이 끝날 때까지 그대로 쓸 수 있어요.
              </p>
            ) : (
              <>
              <p className="mt-5 mb-2 text-xs font-bold text-slate-600">결제 수단</p>
              <MethodPicker value={method} onChange={setMethod} />
              {error && <p role="alert" className="mt-3 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
              <button type="button" disabled={busy} onClick={pay} className="mt-4 w-full rounded-xl bg-indigo-600 py-3 font-black text-white disabled:opacity-50">
                {busy ? "결제창 여는 중…" : `₩${PLAN_PRICES[member.plan][member.cycle].toLocaleString()} 결제하기`}
              </button>
              </>
            )}
            <p className="mt-3 text-[11px] leading-relaxed text-slate-500">결제는 토스페이먼츠를 통해 안전하게 처리돼요. 카드 정보는 찾아줘에 저장되지 않아요.</p>
          </>
        )}
      </div>
    </div>
  );
}
