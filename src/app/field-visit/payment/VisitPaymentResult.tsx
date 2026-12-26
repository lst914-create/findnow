"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { VisitPayment } from "@/lib/fieldVisitTypes";

type Result = { status?: VisitPayment["status"]; amount?: number; virtualAccount?: VisitPayment["virtual_account"]; error?: string };

/** 결제창 성공 후 돌아오는 곳. 여기서 서버가 결제를 승인해야 요청이 중개사에게 보인다. */
export default function VisitPaymentResult() {
  const params = useSearchParams();
  const [result, setResult] = useState<Result | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const body = { paymentKey: params.get("paymentKey"), orderId: params.get("orderId"), amount: Number(params.get("amount")) };
    fetch("/api/field-visits/payment/confirm", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
      .then(async (r) => { const data = (await r.json()) as Result; if (!r.ok) throw new Error(data.error); setResult(data); })
      .catch((e) => setResult({ error: (e instanceof Error && e.message) || "결제를 확인하지 못했습니다." }));
  }, [params]);

  const account = result?.virtualAccount;
  return (
    <div className="mx-auto max-w-lg rounded-3xl border border-slate-200 bg-white p-6">
      {!result ? <p className="text-center text-sm text-slate-500">결제를 확인하고 있어요… 창을 닫지 말아 주세요.</p>
        : result.error || result.status === "ready" ? (
          <>
            <h1 className="text-xl font-black text-slate-900">결제를 완료하지 못했어요</h1>
            <p role="alert" className="mt-3 text-sm text-slate-600">{result.error}</p>
            <p className="mt-2 text-sm text-slate-600">적어 주신 요청서는 그대로 있어요. 내 요청에서 다시 결제할 수 있어요.</p>
          </>
        ) : result.status === "waiting_deposit" && account ? (
          <>
            <h1 className="text-xl font-black text-slate-900">아래 계좌로 입금해 주세요</h1>
            <p className="mt-4 rounded-2xl bg-amber-50 p-4 text-sm leading-7 text-slate-800">{account.bank} <b className="font-mono">{account.account_number}</b><br />예금주 {account.customer_name}<br />{result.amount?.toLocaleString()}원 · {account.due_date.replace("T", " ").slice(0, 16)}까지</p>
            <p className="mt-3 break-keep text-sm text-slate-600">입금이 확인되면 요청이 중개사에게 전달돼요. 계좌는 내 요청에서 다시 볼 수 있어요.</p>
          </>
        ) : (
          <>
            <h1 className="text-xl font-black text-slate-900">임장 요청을 보냈어요</h1>
            <p className="mt-3 break-keep text-sm leading-6 text-slate-600">{result.amount?.toLocaleString()}원을 결제했어요. 중개사가 맡으면 내 요청에 사무소 이름과 연락처가 나와요. 맡기 전에는 언제든 취소하고 전액 돌려받을 수 있어요.</p>
          </>
        )}
      {result && <Link href="/field-visit?tab=mine" className="mt-5 block rounded-xl bg-blue-600 py-3 text-center font-extrabold text-white">내 요청 보기</Link>}
    </div>
  );
}
