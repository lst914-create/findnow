"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import PartnerSignupFields, { emptyPartnerSignup, partnerSignupPayload, partnerSignupProblem, type PartnerSignupValue } from "@/components/PartnerSignupFields";
import { PLAN_PRICES, yearlyDiscountPct, type PaidPlan } from "@/lib/entitlements";
import UnifiedAuthModal from "@/components/UnifiedAuthModal";
import { getStoredUser, isRealAccount } from "@/lib/authStore";
import { setMembership, useMembership, type Membership } from "@/lib/membershipClient";
import { savePendingPlan } from "@/lib/pendingPlan";
import { checkoutEnabled, MethodPicker, startCheckout, type CheckoutMethod } from "@/lib/tossCheckout";

type Props = { plan: PaidPlan; cycle: "monthly" | "yearly"; open: boolean; onClose: () => void; /** 방금 가입한 계정 정보로 신청서를 채운다 */ prefill?: { name?: string; email?: string; phone?: string } };
type Issued = { payment: { amount: number }; partnerEmail: string | null; newPartner: boolean };

const PLAN_NAME: Record<PaidPlan, string> = { premium: "프리미엄", realtor: "공인중개사", business: "로컬 비즈니스" };

/** 결제를 받지 않는 동안의 파트너 가입: 신청서만 접수하고, 운영자가 승인하면서 이용을 열어 준다. */
function PartnerFreeApply({ role, prefill, onClose }: { role: "realtor" | "business"; prefill: { name?: string; email?: string; phone?: string }; onClose: () => void }) {
  const [value, setValue] = useState<PartnerSignupValue>(() => emptyPartnerSignup(prefill));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault(); setError("");
    const problem = partnerSignupProblem(value);
    if (problem) { setError(problem); return; }
    setBusy(true);
    try {
      const response = await fetch("/api/partners", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ role, ...partnerSignupPayload(value) }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "신청을 저장하지 못했습니다.");
      localStorage.setItem(`chajwo_partner_manager_${role}`, JSON.stringify({ id: data.id, secret: data.managementSecret }));
      setDone(true);
    } catch (e) { setError(e instanceof Error ? e.message : "신청을 저장하지 못했습니다."); }
    finally { setBusy(false); }
  }
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-3 sm:p-4" role="dialog" aria-modal="true" aria-label="파트너 가입">
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto overflow-x-hidden rounded-3xl bg-white p-4 text-slate-900 shadow-2xl sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-black">{done ? "가입 신청이 접수됐습니다" : `${PLAN_NAME[role]} 파트너 가입`}</h2>
            {!done && <p className="mt-1 text-sm text-slate-500">지금은 결제 없이 신청을 받아요. 운영자가 자격을 확인하면 이용을 열어 드려요.</p>}
          </div>
          <button type="button" onClick={onClose} className="rounded-full bg-slate-100 px-3 py-1.5 text-sm" aria-label="닫기">✕</button>
        </div>
        {done ? (
          <div className="mt-4 space-y-4 text-sm leading-6">
            <p>파트너 센터에서 검수 결과를 볼 수 있어요. 다른 기기에서는 <b>{value.email}</b>과 방금 정한 비밀번호로 로그인하세요.</p>
            <Link href={role === "realtor" ? "/dashboard/realtor" : "/dashboard/merchant"} onClick={onClose} className="block rounded-xl bg-blue-600 py-3 text-center font-black text-white">파트너 센터에서 진행 상황 보기</Link>
          </div>
        ) : (
          <form onSubmit={submit} className="mt-4 space-y-3">
            <PartnerSignupFields role={role} value={value} onChange={setValue} />
            {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
            <button disabled={busy} className="w-full rounded-xl bg-blue-600 py-3.5 font-black text-white disabled:opacity-50">{busy ? "접수 중…" : "가입 신청하기"}</button>
          </form>
        )}
      </div>
    </div>
  );
}

export default function MembershipApplyModal({ plan, cycle: initialCycle, open, onClose, prefill }: Props) {
  const { member } = useMembership();
  const partner = plan !== "premium";
  // 이미 유료 회원이면 이름·이메일·연락처를 이어받는다 (일반 → 파트너 전환)
  const upgrading = member && member.plan !== plan ? member : null;
  const [partnerMode, setPartnerMode] = useState<"new" | "existing">("new");
  const [cycle, setCycle] = useState(initialCycle);
  // 멤버십은 찾아줘 계정에 연결된다 (회원 ID·이용 키 없이 로그인만 하면 어느 기기에서나 이어진다)
  const [account] = useState(() => { const user = getStoredUser(); return isRealAccount(user) ? user : null; });
  const [needAuth, setNeedAuth] = useState<"login" | "signup" | null>(null);
  const base = { name: upgrading?.name || prefill?.name || account?.name || "", email: upgrading?.email || prefill?.email || account?.email || "", phone: upgrading?.phone || prefill?.phone || account?.phone || "" };
  const [form, setForm] = useState({ ...base, partnerEmail: "", partnerPassword: "" });
  const [signup, setSignup] = useState<PartnerSignupValue>(() => emptyPartnerSignup(base));
  const [agree, setAgree] = useState(false);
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
      if (response.status === 401 && data.needLogin) { startAuth("login"); return; } // 로그인이 만료된 경우
      if (response.status === 409 && data.duplicate) { setPartnerMode("existing"); setForm((prev) => ({ ...prev, partnerEmail: signup.email })); }
      if (!response.ok) throw new Error(data.error || "신청을 저장하지 못했습니다.");
      setMembership(data.member as Membership);
      // 새 파트너면 이 브라우저의 파트너 센터도 바로 로그인된 상태로 만든다
      if (data.partner?.secret) localStorage.setItem(`chajwo_partner_manager_${plan}`, JSON.stringify({ id: data.partner.id, secret: data.partner.secret }));
      const next = { payment: data.payment, partnerEmail: data.partner?.email || (partner ? form.partnerEmail : null), newPartner: Boolean(data.partner?.secret) };
      setIssued(next);
      if (online) await pay(next);
    } catch (e) { setError(e instanceof Error ? e.message : "신청을 저장하지 못했습니다."); }
    finally { setBusy(false); }
  }

  async function pay(target = issued) {
    if (!target) return;
    setPayError(""); setBusy(true);
    try {
      await startCheckout(method, cycle);
    } catch (e) { setPayError(e instanceof Error ? e.message : "결제를 진행하지 못했습니다."); }
    finally { setBusy(false); }
  }

  // 로그인하지 않았으면 가입·로그인부터: 끝나면 이 요금제 신청 창이 자동으로 다시 열린다
  function startAuth(kind: "login" | "signup") {
    savePendingPlan(plan, cycle);
    setNeedAuth(kind);
  }
  if (needAuth) {
    return <UnifiedAuthModal isOpen initialMode={needAuth} initialRole={plan} onClose={() => { setNeedAuth(null); onClose(); }} />;
  }

  // 결제를 받을 수 없어도 중개사·로컬 파트너의 자격 검수 신청은 결제 없이 받는다
  if (partner && online === false && !issued) return <PartnerFreeApply role={plan as "realtor" | "business"} prefill={base} onClose={onClose} />;

  // 결제를 받을 수 없으면 가입·로그인을 시키기 전에 먼저 알린다
  if (online === false && !issued) {
    return (
      <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-3 sm:p-4" role="dialog" aria-modal="true" aria-label="유료 멤버십 안내">
        <div className="w-full max-w-md rounded-3xl border border-slate-700 bg-[#11141b] p-6 text-white shadow-2xl">
          <p className="text-xs font-bold text-amber-300">{price.label}</p>
          <h2 className="mt-1 text-lg font-black">지금은 새 유료 멤버십 신청을 받지 않고 있어요</h2>
          <p className="mt-3 text-sm leading-relaxed text-slate-300">무료 기능은 그대로 이용할 수 있고, 이미 이용 중인 멤버십도 기간이 끝날 때까지 그대로예요.</p>
          <button type="button" onClick={onClose} className="mt-5 w-full rounded-xl bg-amber-400 py-3 font-black text-slate-950">확인</button>
        </div>
      </div>
    );
  }

  const input = "w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white placeholder:text-slate-500";
  const centerHref = plan === "realtor" ? "/dashboard/realtor" : "/dashboard/merchant";
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-3 sm:p-4" role="dialog" aria-modal="true">
      <div className={`max-h-[92vh] w-full overflow-y-auto overflow-x-hidden rounded-3xl border border-slate-700 bg-[#11141b] p-4 text-white sm:p-6 shadow-2xl ${partner ? "max-w-2xl" : "max-w-lg"}`}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold text-amber-300">{price.label}</p>
            <h2 className="mt-1 text-xl font-black">{issued ? "가입 신청이 접수됐습니다" : !account ? "로그인하고 신청하기" : partner ? `${PLAN_NAME[plan]} 파트너 가입` : "구독 신청"}</h2>
            {!issued && account && prefill && <p className="mt-1 text-xs text-emerald-300">회원가입이 끝났어요. 이어서 {PLAN_NAME[plan]} 신청{partner ? "·파트너 인증" : ""}과 결제를 진행해요.</p>}
            {!issued && account && partner && !prefill && <p className="mt-1 text-xs text-slate-400">요금제 결제 신청과 파트너 자격 검수를 한 번에 접수해요.</p>}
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
                <p className="font-black text-amber-200">① 결제</p>
                <p className="mt-2">금액: <b>₩{issued.payment.amount.toLocaleString()}</b> ({cycle === "yearly" ? "연간" : "월간"})</p>
                <p className="mt-1 text-slate-300">신청 내역은 계정에 저장됐어요. 결제 방법은 입력하신 연락처로 바로 안내해 드려요.</p>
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
            <button type="button" onClick={onClose} className="w-full rounded-xl bg-amber-400 py-3 font-black text-slate-950">확인</button>
          </div>
        ) : !account ? (
          <div className="mt-5 space-y-3 text-sm">
            <p className="rounded-2xl border border-slate-700 bg-slate-900 p-4 leading-relaxed text-slate-200">
              유료 멤버십은 <b>찾아줘 계정</b>에 연결돼요. 로그인만 하면 휴대폰·PC 어디서나 그대로 이어지고, 따로 기억할 번호는 없어요.
              <br />가입하거나 로그인하면 이 신청 화면이 바로 다시 열려요.
            </p>
            <button type="button" onClick={() => startAuth("signup")} className="w-full rounded-xl bg-amber-400 py-3 font-black text-slate-950">회원가입하고 신청하기</button>
            <button type="button" onClick={() => startAuth("login")} className="w-full rounded-xl border border-slate-600 py-3 font-bold text-white">이미 계정이 있어요 · 로그인</button>
          </div>
        ) : (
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
                  <span className="block text-xs text-slate-400">{value === "yearly" ? `연간 (${yearlyDiscountPct(price.monthly, price.yearly)}% 할인)` : "월간"}</span>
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
          </form>
        )}
      </div>
    </div>
  );
}
