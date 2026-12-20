"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import PartnerSignupFields, { emptyPartnerSignup, partnerSignupPayload, partnerSignupProblem, type PartnerSignupValue } from "@/components/PartnerSignupFields";
import { PLAN_PRICES, type PaidPlan } from "@/lib/entitlements";
import { linkMembership, setMembership, useMembership, type Membership } from "@/lib/membershipClient";
import { checkoutEnabled, ISSUED_STORAGE_KEY, MethodPicker, startCheckout, type CheckoutMethod } from "@/lib/tossCheckout";

type Props = { plan: PaidPlan; cycle: "monthly" | "yearly"; open: boolean; onClose: () => void; /** 방금 가입한 계정 정보로 신청서를 채운다 */ prefill?: { name?: string; email?: string; phone?: string } };
type Issued = { memberId: string; accessKey: string; payment: { amount: number; account: string | null; depositor: string }; partnerEmail: string | null; newPartner: boolean };

const PLAN_NAME: Record<PaidPlan, string> = { premium: "프리미엄", realtor: "공인중개사", business: "로컬 비즈니스" };

export default function MembershipApplyModal({ plan, cycle: initialCycle, open, onClose, prefill }: Props) {
  const { member } = useMembership();
  const partner = plan !== "premium";
  // 이미 유료 회원이면 이름·이메일·연락처를 이어받는다 (일반 → 파트너 전환)
  const upgrading = member && member.plan !== plan ? member : null;
  const [mode, setMode] = useState<"apply" | "link">("apply");
  const [partnerMode, setPartnerMode] = useState<"new" | "existing">("new");
  const [cycle, setCycle] = useState(initialCycle);
  const [form, setForm] = useState({ name: upgrading?.name || prefill?.name || "", email: upgrading?.email || prefill?.email || "", phone: upgrading?.phone || prefill?.phone || "", partnerEmail: "", partnerPassword: "" });
  const [signup, setSignup] = useState<PartnerSignupValue>(() => emptyPartnerSignup({ name: upgrading?.name || prefill?.name, email: upgrading?.email || prefill?.email, phone: upgrading?.phone || prefill?.phone }));
  const [agree, setAgree] = useState(false);
  const [link, setLink] = useState({ memberId: "", accessKey: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [issued, setIssued] = useState<Issued | null>(null);
  // 토스페이먼츠 키가 설정돼 있으면 카드·휴대폰·가상계좌·계좌이체로 바로 결제, 아니면 예전처럼 결제 안내만 보여 준다
  const [online, setOnline] = useState<boolean | null>(null);
  const [method, setMethod] = useState<CheckoutMethod>("CARD");
  const [payError, setPayError] = useState("");
  useEffect(() => { if (open && online === null) void checkoutEnabled().then(setOnline); }, [open, online]);
  if (!open) return null;
  const price = PLAN_PRICES[plan];
  const newPartner = partner && partnerMode === "new";

  async function apply(event: FormEvent) {
    event.preventDefault(); setError("");
    if (newPartner) {
      const problem = partnerSignupProblem(signup);
      if (problem) { setError(problem); return; }
    }
    setBusy(true);
    try {
      const payload = newPartner
        ? { plan, cycle, agreeTerms: agree, partner: partnerSignupPayload(signup) }
        : { ...form, plan, cycle, agreeTerms: agree };
      const response = await fetch("/api/membership/apply", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const data = await response.json();
      if (response.status === 409 && data.duplicate) { setPartnerMode("existing"); setForm((prev) => ({ ...prev, partnerEmail: signup.email })); }
      if (!response.ok) throw new Error(data.error || "신청을 저장하지 못했습니다.");
      setMembership(data.member as Membership);
      // 새 파트너면 이 브라우저의 파트너 센터도 바로 로그인된 상태로 만든다
      if (data.partner?.secret) localStorage.setItem(`chajwo_partner_manager_${plan}`, JSON.stringify({ id: data.partner.id, secret: data.partner.secret }));
      const next = { memberId: data.memberId, accessKey: data.accessKey, payment: data.payment, partnerEmail: data.partner?.email || (partner ? form.partnerEmail : null), newPartner: Boolean(data.partner?.secret) };
      setIssued(next);
      if (online) await pay(next);
    } catch (e) { setError(e instanceof Error ? e.message : "신청을 저장하지 못했습니다."); }
    finally { setBusy(false); }
  }

  // 결제창으로 넘어가도 결제 완료 화면에서 회원 ID·이용 키를 다시 보여 줄 수 있게 잠시 보관한다
  async function pay(target = issued) {
    if (!target) return;
    setPayError(""); setBusy(true);
    try {
      sessionStorage.setItem(ISSUED_STORAGE_KEY, JSON.stringify({ memberId: target.memberId, accessKey: target.accessKey }));
      await startCheckout(method, cycle);
    } catch (e) { setPayError(e instanceof Error ? e.message : "결제를 진행하지 못했습니다."); }
    finally { setBusy(false); }
  }

  async function connect(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try { await linkMembership(link.memberId.trim(), link.accessKey.trim()); onClose(); }
    catch (e) { setError(e instanceof Error ? e.message : "연결하지 못했습니다."); }
    finally { setBusy(false); }
  }

  const input = "w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white placeholder:text-slate-500";
  const centerHref = plan === "realtor" ? "/dashboard/realtor" : "/dashboard/merchant";
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-3 sm:p-4" role="dialog" aria-modal="true">
      <div className={`max-h-[92vh] w-full overflow-y-auto overflow-x-hidden rounded-3xl border border-slate-700 bg-[#11141b] p-4 text-white sm:p-6 shadow-2xl ${partner ? "max-w-2xl" : "max-w-lg"}`}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold text-amber-300">{price.label}</p>
            <h2 className="mt-1 text-xl font-black">{issued ? "가입 신청이 접수됐습니다" : mode === "link" ? "기존 멤버십 연결" : partner ? `${PLAN_NAME[plan]} 파트너 가입` : "구독 신청"}</h2>
            {!issued && mode === "apply" && prefill && <p className="mt-1 text-xs text-emerald-300">회원가입이 끝났어요. 이어서 {PLAN_NAME[plan]} 신청{partner ? "·파트너 인증" : ""}과 결제를 진행해요.</p>}
            {!issued && mode === "apply" && partner && !prefill && <p className="mt-1 text-xs text-slate-400">요금제 결제 신청과 파트너 자격 검수를 한 번에 접수해요.</p>}
          </div>
          <button type="button" onClick={onClose} className="rounded-full bg-slate-800 px-3 py-1.5 text-sm" aria-label="닫기">✕</button>
        </div>

        {issued ? (
          <div className="mt-5 space-y-4 text-sm">
            {online ? (
              <div className="rounded-2xl border border-amber-400/40 bg-amber-400/10 p-4">
                <p className="font-black text-amber-200">① 결제</p>
                <p className="mt-2">금액: <b>₩{issued.payment.amount.toLocaleString()}</b> ({cycle === "yearly" ? "연간" : "월간"}) · 아직 결제가 끝나지 않았어요.</p>
                <div className="mt-3"><MethodPicker value={method} onChange={setMethod} dark /></div>
                {payError && <p role="alert" className="mt-3 rounded-xl bg-rose-500/15 p-3 text-rose-200">{payError}</p>}
                <button type="button" disabled={busy} onClick={() => pay()} className="mt-3 w-full rounded-xl bg-amber-400 py-2.5 font-black text-slate-950 disabled:opacity-50">
                  {busy ? "결제창 여는 중…" : "결제창 다시 열기"}
                </button>
              </div>
            ) : (
              <div className="rounded-2xl border border-amber-400/40 bg-amber-400/10 p-4">
                <p className="font-black text-amber-200">① 결제 안내</p>
                <p className="mt-2">금액: <b>₩{issued.payment.amount.toLocaleString()}</b> ({cycle === "yearly" ? "연간" : "월간"})</p>
                {issued.payment.account
                  ? <p className="mt-1">입금 계좌: <b>{issued.payment.account}</b></p>
                  : <p className="mt-1 text-slate-300">결제 방법은 운영자가 입력하신 연락처로 안내합니다.</p>}
                <p className="mt-1">입금자명: <b>{issued.payment.depositor}</b> (확인용으로 그대로 써 주세요)</p>
              </div>
            )}
            {partner && (
              <div className="rounded-2xl border border-sky-400/40 bg-sky-400/10 p-4">
                <p className="font-black text-sky-200">② 파트너 검수</p>
                <p className="mt-2 text-slate-200">{issued.newPartner ? "파트너 신청도 함께 접수됐어요." : "기존 파트너 신청과 연결했어요."} 운영자가 자격을 확인하고 결제를 확인하면 프로필과 게시물 노출이 시작돼요. 승인되지 않으면 결제 금액은 환불해 드려요.</p>
                {issued.partnerEmail && <p className="mt-2">파트너 센터 로그인: <b>{issued.partnerEmail}</b> + 직접 정한 비밀번호</p>}
                <Link href={centerHref} onClick={onClose} className="mt-3 inline-flex rounded-xl bg-sky-400 px-4 py-2 font-black text-slate-950">파트너 센터에서 진행 상황 보기 →</Link>
              </div>
            )}
            <details className="rounded-2xl border border-slate-700 bg-slate-900 p-4" open={!partner}>
              <summary className="cursor-pointer font-black">{partner ? "회원 ID·이용 키 (파트너 센터 로그인으로 대신할 수 있어요)" : "다른 기기에서 쓰려면 꼭 보관하세요"}</summary>
              <p className="mt-2 break-all font-mono text-xs">회원 ID: {issued.memberId}</p>
              <p className="mt-1 break-all font-mono text-xs">이용 키: {issued.accessKey}</p>
              <p className="mt-2 text-xs text-rose-300">이용 키는 다시 보여드릴 수 없습니다.{partner ? " 파트너 센터에 로그인하면 요금제도 자동으로 연결돼요." : ""}</p>
              <button type="button" className="mt-3 rounded-lg bg-slate-700 px-3 py-1.5 text-xs font-bold"
                onClick={() => navigator.clipboard?.writeText(`회원 ID: ${issued.memberId}\n이용 키: ${issued.accessKey}`)}>복사</button>
            </details>
            <button type="button" onClick={onClose} className="w-full rounded-xl bg-amber-400 py-3 font-black text-slate-950">확인</button>
          </div>
        ) : mode === "apply" ? (
          <form onSubmit={apply} className="mt-5 space-y-3 text-sm">
            {upgrading && (
              <p className="rounded-xl border border-emerald-400/40 bg-emerald-400/10 p-3 text-emerald-100">
                지금 <b>{PLAN_NAME[upgrading.plan]}</b> 회원이에요. {PLAN_NAME[plan]} 요금제로 바꾸면 이름·연락처를 이어받고, 결제가 확인되는 날부터 새 요금제가 적용돼요. 남은 기간 처리는 운영자가 안내해 드려요.
              </p>
            )}
            <div className="grid grid-cols-2 gap-2">
              {(["yearly", "monthly"] as const).map((value) => (
                <button key={value} type="button" onClick={() => setCycle(value)}
                  className={`rounded-xl border px-3 py-2.5 text-left ${cycle === value ? "border-amber-400 bg-amber-400/10" : "border-slate-700"}`}>
                  <span className="block text-xs text-slate-400">{value === "yearly" ? "연간 (23% 할인)" : "월간"}</span>
                  <b>₩{price[value].toLocaleString()}</b>
                </button>
              ))}
            </div>

            {partner && (
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-900 p-1 text-xs font-bold">
                <button type="button" onClick={() => { setPartnerMode("new"); setError(""); }} className={`rounded-lg py-2 ${partnerMode === "new" ? "bg-white text-slate-900" : "text-slate-400"}`}>처음 가입해요</button>
                <button type="button" onClick={() => { setPartnerMode("existing"); setError(""); }} className={`rounded-lg py-2 ${partnerMode === "existing" ? "bg-white text-slate-900" : "text-slate-400"}`}>이미 파트너예요 (연장·재결제)</button>
              </div>
            )}

            {newPartner ? (
              <div className="min-w-0 rounded-2xl bg-white p-3 text-slate-900 sm:p-4">
                <PartnerSignupFields role={plan as "realtor" | "business"} value={signup} onChange={setSignup} />
              </div>
            ) : (
              <>
                <input className={input} placeholder="이름" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
                <input className={input} placeholder="이메일" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
                <input className={input} placeholder="연락처" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} required />
                {partner && (
                  <div className="space-y-2 rounded-2xl border border-slate-700 p-3">
                    <p className="text-xs text-slate-300">파트너 센터에 로그인할 때 쓰는 이메일과 비밀번호를 넣어 주세요.</p>
                    <input className={input} type="email" placeholder="파트너 센터 로그인 이메일" value={form.partnerEmail} onChange={(e) => setForm({ ...form, partnerEmail: e.target.value })} required />
                    <input className={input} type="password" autoComplete="current-password" placeholder="파트너 센터 비밀번호" value={form.partnerPassword} onChange={(e) => setForm({ ...form, partnerPassword: e.target.value })} required />
                  </div>
                )}
              </>
            )}

            {online && (
              <div>
                <p className="mb-2 text-xs font-bold text-slate-300">결제 수단</p>
                <MethodPicker value={method} onChange={setMethod} dark />
              </div>
            )}
            <label className="flex items-start gap-2 text-xs text-slate-300">
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5" />
              <span><Link href="/terms" className="underline">이용약관</Link>(결제·갱신·청약철회 및 환불 조항 포함)을 확인했고 동의합니다.</span>
            </label>
            {error && <p role="alert" className="rounded-xl bg-rose-500/15 p-3 text-rose-200">{error}</p>}
            <button disabled={busy || !agree} className="w-full rounded-xl bg-amber-400 py-3 font-black text-slate-950 shadow-[0_4px_0_0_#b45309] transition active:translate-y-1 active:shadow-none disabled:opacity-50">
              {busy ? "접수 중…" : online ? `${newPartner ? "파트너 가입 신청하고 " : "신청하고 "}₩${price[cycle].toLocaleString()} 결제하기` : newPartner ? "파트너 가입 신청하고 결제 안내 받기" : "신청하고 결제 안내 받기"}
            </button>
            {!partner && <button type="button" onClick={() => { setMode("link"); setError(""); }} className="w-full text-xs text-slate-400 underline">이미 신청했어요 · 회원 ID로 연결</button>}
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
