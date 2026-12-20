"use client";

import { useState } from "react";
import { featureLabel, PLAN_PRICES } from "@/lib/entitlements";
import { STATUS_LABEL, unlinkMembership, updateMembership, useMembership } from "@/lib/membershipClient";

const day = (iso: string | null) => (iso ? iso.slice(0, 10) : "-");

/** 내 멤버십: 상태·기간·남은 일수·결제 내역·연장/해지 요청. */
export default function MembershipStatusCard({ onApply }: { onApply?: () => void }) {
  const { member, loaded } = useMembership();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  if (!loaded) return <div className="rounded-2xl border border-slate-200 p-4 text-sm text-slate-500">멤버십 확인 중…</div>;
  if (!member) return (
    <div className="rounded-2xl border border-slate-200 p-4 text-sm">
      <p className="font-bold text-slate-800">이 브라우저에 연결된 유료 멤버십이 없습니다.</p>
      <p className="mt-1 text-slate-500">유료 기능은 결제가 확인된 멤버십에서만 열립니다.</p>
      {onApply && <button type="button" onClick={onApply} className="mt-3 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white">요금제 보기 · 신청</button>}
    </div>
  );
  const run = async (action: Parameters<typeof updateMembership>[0], done: string) => {
    setBusy(true); setMessage("");
    try { await updateMembership(action); setMessage(done); } catch (e) { setMessage(e instanceof Error ? e.message : "처리하지 못했습니다."); }
    finally { setBusy(false); }
  };
  const tone = member.status === "active" ? "bg-emerald-50 text-emerald-700" : member.status === "pending" || member.status === "grace" ? "bg-amber-50 text-amber-700" : "bg-rose-50 text-rose-700";
  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-black text-slate-900">{PLAN_PRICES[member.plan].label} · {member.cycle === "yearly" ? "연간" : "월간"}</p>
        <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${tone}`}>{STATUS_LABEL[member.status]}</span>
      </div>
      {member.status === "pending" && <p className="text-slate-600">결제 확인을 기다리고 있습니다. 금액 ₩{member.amount_due.toLocaleString()}. 확인되면 바로 이용 기간이 시작됩니다.</p>}
      {member.period_end && (
        <p className="text-slate-600">이용 기간 {day(member.period_start)} ~ {day(member.period_end)}
          {member.days_left !== null && member.days_left >= 0 && <b className="ml-1 text-slate-900">(D-{member.days_left})</b>}
        </p>
      )}
      {member.status === "grace" && <p className="text-amber-700">기간이 끝났습니다. 3일 안에 연장 결제가 확인되면 끊김 없이 이어집니다.</p>}
      {member.features.length > 0 && (
        <details><summary className="cursor-pointer text-xs font-bold text-slate-500">이용 중인 기능 {member.features.length}개</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-slate-600">{member.features.map((key) => <li key={key}>{featureLabel(key)}</li>)}</ul>
        </details>
      )}
      {member.payments.length > 0 && (
        <details><summary className="cursor-pointer text-xs font-bold text-slate-500">결제 내역 {member.payments.length}건</summary>
          <ul className="mt-2 space-y-1 text-xs text-slate-600">{member.payments.map((p) => (
            <li key={p.id}>{day(p.paid_at)} · {p.kind === "refund" ? "환불" : "결제"} ₩{Math.abs(p.amount).toLocaleString()} · {p.method}{p.period_end && p.kind === "payment" ? ` · ~${day(p.period_end)}` : ""}</li>
          ))}</ul>
        </details>
      )}
      <div className="flex flex-wrap gap-2">
        {member.status !== "suspended" && (
          <a href="/membership/payment" className="rounded-xl bg-indigo-600 px-3 py-2 text-xs font-bold text-white">{member.status === "pending" ? "결제하기" : "연장 결제"}</a>
        )}
        {member.status !== "pending" && member.status !== "suspended" && (
          <button disabled={busy || Boolean(member.renewal_requested_at)} onClick={() => run("request_renewal", "연장 요청을 보냈습니다. 결제 안내를 연락처로 드립니다.")}
            className="rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">{member.renewal_requested_at ? "연장 요청됨" : "기간 연장 요청"}</button>
        )}
        {member.status === "active" && (member.auto_renew
          ? <button disabled={busy} onClick={() => run("cancel_auto_renew", "다음 기간부터 연장 안내를 하지 않습니다. 남은 기간은 그대로 이용할 수 있습니다.")} className="rounded-xl border px-3 py-2 text-xs font-bold">연장 안내 중지(해지)</button>
          : <button disabled={busy} onClick={() => run("resume_auto_renew", "연장 안내를 다시 받습니다.")} className="rounded-xl border px-3 py-2 text-xs font-bold">연장 안내 다시 받기</button>)}
        <button disabled={busy} onClick={() => void unlinkMembership()} className="rounded-xl px-3 py-2 text-xs text-slate-500 underline">이 브라우저 연결 해제</button>
      </div>
      <p className="break-all text-[11px] text-slate-400">회원 ID {member.id}</p>
      {message && <p className="text-xs font-bold text-slate-700">{message}</p>}
    </div>
  );
}
