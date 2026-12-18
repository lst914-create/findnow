"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { PLAN_PRICES, type PaidPlan } from "@/lib/entitlements";
import { linkMembership, setMembership, type Membership } from "@/lib/membershipClient";

type Props = { plan: PaidPlan; cycle: "monthly" | "yearly"; open: boolean; onClose: () => void };
type Issued = { memberId: string; accessKey: string; payment: { amount: number; account: string | null; depositor: string } };

export default function MembershipApplyModal({ plan, cycle: initialCycle, open, onClose }: Props) {
  const [mode, setMode] = useState<"apply" | "link">("apply");
  const [cycle, setCycle] = useState(initialCycle);
  const [form, setForm] = useState({ name: "", email: "", phone: "", partnerId: "", partnerSecret: "" });
  const [agree, setAgree] = useState(false);
  const [link, setLink] = useState({ memberId: "", accessKey: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [issued, setIssued] = useState<Issued | null>(null);
  if (!open) return null;
  const price = PLAN_PRICES[plan];
  const partner = plan !== "premium";

  async function apply(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const response = await fetch("/api/membership/apply", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...form, plan, cycle, agreeTerms: agree }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "신청을 저장하지 못했습니다.");
      setMembership(data.member as Membership);
      setIssued({ memberId: data.memberId, accessKey: data.accessKey, payment: data.payment });
    } catch (e) { setError(e instanceof Error ? e.message : "신청을 저장하지 못했습니다."); }
    finally { setBusy(false); }
  }

  async function connect(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try { await linkMembership(link.memberId.trim(), link.accessKey.trim()); onClose(); }
    catch (e) { setError(e instanceof Error ? e.message : "연결하지 못했습니다."); }
    finally { setBusy(false); }
  }

  const input = "w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white placeholder:text-slate-500";
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-slate-700 bg-[#11141b] p-6 text-white shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold text-amber-300">{price.label}</p>
            <h2 className="mt-1 text-xl font-black">{issued ? "신청이 접수됐습니다" : mode === "apply" ? "구독 신청" : "기존 멤버십 연결"}</h2>
          </div>
          <button type="button" onClick={onClose} className="rounded-full bg-slate-800 px-3 py-1.5 text-sm" aria-label="닫기">✕</button>
        </div>

        {issued ? (
          <div className="mt-5 space-y-4 text-sm">
            <div className="rounded-2xl border border-amber-400/40 bg-amber-400/10 p-4">
              <p className="font-black text-amber-200">결제 안내</p>
              <p className="mt-2">금액: <b>₩{issued.payment.amount.toLocaleString()}</b> ({cycle === "yearly" ? "연간" : "월간"})</p>
              {issued.payment.account
                ? <p className="mt-1">입금 계좌: <b>{issued.payment.account}</b></p>
                : <p className="mt-1 text-slate-300">결제 방법은 운영자가 입력하신 연락처로 안내합니다.</p>}
              <p className="mt-1">입금자명: <b>{issued.payment.depositor}</b> (확인용으로 그대로 써 주세요)</p>
              <p className="mt-2 text-xs text-slate-300">운영자가 결제를 확인하면 바로 이용 기간이 시작되고 기능이 열립니다. 이 브라우저는 이미 연결돼 있습니다.</p>
            </div>
            <div className="rounded-2xl border border-slate-700 bg-slate-900 p-4">
              <p className="font-black">다른 기기에서 쓰려면 꼭 보관하세요</p>
              <p className="mt-2 break-all font-mono text-xs">회원 ID: {issued.memberId}</p>
              <p className="mt-1 break-all font-mono text-xs">이용 키: {issued.accessKey}</p>
              <p className="mt-2 text-xs text-rose-300">이용 키는 다시 보여드릴 수 없습니다.</p>
              <button type="button" className="mt-3 rounded-lg bg-slate-700 px-3 py-1.5 text-xs font-bold"
                onClick={() => navigator.clipboard?.writeText(`회원 ID: ${issued.memberId}\n이용 키: ${issued.accessKey}`)}>복사</button>
            </div>
            <button type="button" onClick={onClose} className="w-full rounded-xl bg-amber-400 py-3 font-black text-slate-950">확인</button>
          </div>
        ) : mode === "apply" ? (
          <form onSubmit={apply} className="mt-5 space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-2">
              {(["yearly", "monthly"] as const).map((value) => (
                <button key={value} type="button" onClick={() => setCycle(value)}
                  className={`rounded-xl border px-3 py-2.5 text-left ${cycle === value ? "border-amber-400 bg-amber-400/10" : "border-slate-700"}`}>
                  <span className="block text-xs text-slate-400">{value === "yearly" ? "연간 (23% 할인)" : "월간"}</span>
                  <b>₩{price[value].toLocaleString()}</b>
                </button>
              ))}
            </div>
            <input className={input} placeholder="이름" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            <input className={input} placeholder="이메일" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
            <input className={input} placeholder="연락처" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} required />
            {partner && (
              <div className="space-y-2 rounded-2xl border border-slate-700 p-3">
                <p className="text-xs text-slate-300">파트너 요금제는 자격 검수를 거친 파트너 신청과 연결됩니다. 아직이면{" "}
                  <Link className="font-bold text-sky-300 underline" href={plan === "realtor" ? "/dashboard/realtor" : "/dashboard/merchant"}>파트너 센터에서 먼저 신청</Link>하세요.</p>
                <input className={input} placeholder="파트너 ID" value={form.partnerId} onChange={(e) => setForm({ ...form, partnerId: e.target.value })} required />
                <input className={input} placeholder="파트너 관리 키" value={form.partnerSecret} onChange={(e) => setForm({ ...form, partnerSecret: e.target.value })} required />
              </div>
            )}
            <label className="flex items-start gap-2 text-xs text-slate-300">
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5" />
              <span><Link href="/terms" className="underline">이용약관</Link>(결제·갱신·청약철회 및 환불 조항 포함)을 확인했고 동의합니다.</span>
            </label>
            {error && <p role="alert" className="rounded-xl bg-rose-500/15 p-3 text-rose-200">{error}</p>}
            <button disabled={busy || !agree} className="w-full rounded-xl bg-amber-400 py-3 font-black text-slate-950 disabled:opacity-50">{busy ? "접수 중…" : "신청하고 결제 안내 받기"}</button>
            <button type="button" onClick={() => { setMode("link"); setError(""); }} className="w-full text-xs text-slate-400 underline">이미 신청했어요 · 회원 ID로 연결</button>
          </form>
        ) : (
          <form onSubmit={connect} className="mt-5 space-y-3 text-sm">
            <input className={input} placeholder="회원 ID" value={link.memberId} onChange={(e) => setLink({ ...link, memberId: e.target.value })} required />
            <input className={input} placeholder="이용 키" value={link.accessKey} onChange={(e) => setLink({ ...link, accessKey: e.target.value })} required />
            {error && <p role="alert" className="rounded-xl bg-rose-500/15 p-3 text-rose-200">{error}</p>}
            <button disabled={busy} className="w-full rounded-xl bg-amber-400 py-3 font-black text-slate-950 disabled:opacity-50">{busy ? "확인 중…" : "이 브라우저에 연결"}</button>
            <button type="button" onClick={() => { setMode("apply"); setError(""); }} className="w-full text-xs text-slate-400 underline">새로 신청하기</button>
          </form>
        )}
      </div>
    </div>
  );
}
