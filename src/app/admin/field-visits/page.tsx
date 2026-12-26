"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { VISIT_STATUS, visitTier, type AdminVisit } from "@/lib/fieldVisitTypes";

const ASK = { cancel: "요청을 취소하고 결제 금액을 전액 환불할까요?", refund: "결제 금액을 전액 환불할까요?", close: "요청을 환불 없이 마무리할까요?", sync: "" };
const PAY = { ready: "결제 전", waiting_deposit: "입금 대기", paid: "결제 완료" };
const REFUND = { needed: "환불 필요", done: "환불 완료", none: "환불 없이 마무리" };
const button = "rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold";

export default function AdminFieldVisitsPage() {
  const [visits, setVisits] = useState<AdminVisit[] | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    const response = await fetch("/api/admin/field-visits", { cache: "no-store" }).catch(() => null);
    const data = (await response?.json().catch(() => null)) as { visits?: AdminVisit[]; error?: string } | null;
    if (response?.ok && data?.visits) { setVisits(data.visits); setError(""); } else setError(data?.error || "임장 요청을 불러오지 못했습니다.");
  }, []);
  useEffect(() => { const first = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(first); }, [load]);

  async function act(visit: AdminVisit, action: keyof typeof ASK) {
    if (ASK[action] && !window.confirm(`'${visit.target}' ${ASK[action]}`)) return;
    const response = await fetch("/api/admin/field-visits", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: visit.id, action }) }).catch(() => null);
    const data = (await response?.json().catch(() => null)) as { error?: string } | null;
    await load();
    if (!response?.ok) setError(data?.error || "처리하지 못했습니다.");
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 sm:px-8">
      <div className="mx-auto max-w-4xl space-y-4">
        <header className="flex items-center justify-between gap-3"><h1 className="text-3xl font-black">임장 요청</h1><Link href="/admin" className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold">← 관리자 홈</Link></header>
        {error && <p role="alert" className="rounded-xl bg-rose-50 p-4 text-sm text-rose-800">{error}{error.includes("인증") && <Link href="/admin" className="ml-2 underline">관리자 로그인</Link>}</p>}
        {!visits && !error && <p className="text-sm text-slate-500">불러오는 중…</p>}
        {visits?.length === 0 && <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">아직 들어온 임장 요청이 없습니다.</p>}
        {visits?.map((v) => (
          <article key={v.id} className="rounded-2xl border border-slate-200 bg-white p-5 text-sm">
            <p className="text-xs font-bold text-blue-700">{VISIT_STATUS[v.status]} · {v.kind} · {v.region} · {v.created_at.slice(0, 10)}{v.partner_name ? ` · ${v.partner_name}` : ""}</p>
            <h2 className="mt-1 text-base font-extrabold">{v.target}</h2>
            <p className="mt-1 whitespace-pre-wrap leading-6">{v.detail}</p>
            <p className="mt-2 text-xs text-slate-600">{v.name} · {v.contact}</p>
            {v.payment && <p className="mt-1 text-xs text-slate-600">{visitTier(v).label} {v.payment.amount.toLocaleString()}원 · {PAY[v.payment.status]}{v.payment.refund ? ` · ${REFUND[v.payment.refund]}${v.payment.refund === "done" ? ` ${v.payment.refunded_amount.toLocaleString()}원` : ""}` : ""} · 주문번호 {v.payment.order_id}</p>}
            {v.payment?.refund === "needed" && <p className="mt-2 rounded-xl bg-amber-50 p-3 text-xs leading-5 text-amber-900">{v.refund_note || "중개사가 맡은 뒤 취소한 요청입니다. 진행 정도를 확인해 환불 금액을 정해 주세요."} 일부만 돌려주거나 가상계좌로 환불할 때는 토스페이먼츠 상점관리자에서 처리한 뒤 &lsquo;토스 상태 반영&rsquo;을 눌러 주세요.</p>}
            <div className="mt-3 flex flex-wrap gap-2">
              {(v.status === "open" || v.status === "accepted") && <button type="button" onClick={() => act(v, "cancel")} className={button}>{v.payment ? "취소하고 전액 환불" : "요청 취소"}</button>}
              {v.payment?.refund === "needed" && <><button type="button" onClick={() => act(v, "refund")} className={button}>전액 환불</button><button type="button" onClick={() => act(v, "close")} className={button}>환불 없이 마무리</button></>}
              {v.payment && <button type="button" onClick={() => act(v, "sync")} className={button}>토스 상태 반영</button>}
            </div>
          </article>
        ))}
      </div>
    </main>
  );
}
