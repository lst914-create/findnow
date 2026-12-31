"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { PRICING_PLANS, UserRole } from "@/types/auth";
import MembershipApplyModal from "@/components/MembershipApplyModal";
import { yearlyDiscountPct, type PaidPlan } from "@/lib/entitlements";
import { STATUS_LABEL, useMembership } from "@/lib/membershipClient";
import { checkoutEnabled } from "@/lib/tossCheckout";

interface PricingSectionProps {
  onSelectPlan: (role: UserRole, billingCycle: "monthly" | "yearly") => void;
  selectedRole?: UserRole;
  showCloseButton?: boolean;
  onClose?: () => void;
}

export default function PricingSection({
  onSelectPlan,
  selectedRole,
  showCloseButton,
  onClose,
}: PricingSectionProps) {
  // 결제 주기: 연간 선결제 또는 월간 결제
  const [billingCycle, setBillingCycle] = useState<"monthly" | "yearly">("yearly");
  const [applyPlan, setApplyPlan] = useState<PaidPlan | null>(null);
  const { member } = useMembership();
  const [online, setOnline] = useState<boolean | null>(null);
  useEffect(() => { void checkoutEnabled().then(setOnline); }, []);

  return (
    <div className="bg-[#0c0e12] text-white rounded-3xl p-5 sm:p-8 lg:p-10 border border-slate-800 shadow-2xl relative overflow-hidden font-sans">
      {/* 닫기 버튼 (모달일 경우) */}
      {showCloseButton && onClose && (
        <button
          onClick={onClose}
          className="absolute top-5 right-5 w-10 h-10 rounded-full bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer z-20"
          aria-label="닫기"
        >
          ✕
        </button>
      )}

      {/* 상단 헤더 */}
      <div className="text-center max-w-3xl mx-auto mb-8 sm:mb-12">
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-slate-800/80 border border-slate-700 text-xs font-bold text-amber-400 mb-4">
          <span>✨ 찾아줘 멤버십 & 파트너 요금제</span>
        </div>
        <h2 className="text-2xl sm:text-4xl lg:text-5xl font-black tracking-tight text-white mb-3">
          귀하에게 맞는 요금제 선택
        </h2>
        <p className="text-xs sm:text-sm text-slate-400 leading-relaxed max-w-3xl mx-auto sm:whitespace-nowrap">
          전국 실거래 흐름, 단지 비교, 입지·정비사업 분석을 하나의 PRO 멤버십으로 이용할 수 있습니다.
        </p>
        <p className="mt-3 text-xs font-bold text-amber-300">{online === false ? "지금은 새 유료 멤버십 신청을 받지 않고 있어요. 무료 기능은 그대로 이용할 수 있고, 공인중개사·로컬 파트너는 결제 없이 가입 신청을 받습니다." : "카드·휴대폰·가상계좌·계좌이체로 결제하면 바로 이용 기간이 시작됩니다. 만료 전에 연장 안내를 드립니다."}</p>
        {member && (
          <p className="mt-2 text-xs text-slate-300">내 멤버십: <b>{PRICING_PLANS.find((p) => p.id === member.plan)?.name}</b> · {STATUS_LABEL[member.status]}
            {member.period_end ? ` · ${member.period_end.slice(0, 10)}까지` : ""}</p>
        )}

        {/* 결제 주기 스위처 */}
        <div className="mt-6 inline-flex p-1.5 rounded-2xl bg-slate-900 border border-slate-800 shadow-inner">
          <button
            type="button"
            onClick={() => setBillingCycle("monthly")}
            className={`px-5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
              billingCycle === "monthly"
                ? "bg-slate-800 text-white shadow-sm"
                : "text-slate-400 hover:text-white"
            }`}
          >
            매월 결제
          </button>
          <button
            type="button"
            onClick={() => setBillingCycle("yearly")}
            className={`px-5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              billingCycle === "yearly"
                ? "bg-amber-400 text-slate-950 font-black shadow-sm"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <span>매년 결제</span>
            <span className="px-1.5 py-0.5 rounded-md text-[10px] bg-emerald-500 text-white font-extrabold leading-none">
              {Math.max(...PRICING_PLANS.filter((p) => p.monthlyPrice > 0).map((p) => yearlyDiscountPct(p.monthlyPrice, p.yearlyTotal)))}% 할인
            </span>
          </button>
        </div>
      </div>

      {/* 4개 요금제 카드 그리드 */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 sm:gap-5 max-w-7xl mx-auto items-stretch">
        {PRICING_PLANS.map((plan) => {
          const isSelected = selectedRole === plan.id;
          const isPro = plan.isPopular;
          const displayPrice =
            plan.id === "general"
              ? 0
              : billingCycle === "yearly"
              ? plan.yearlyPricePerMonth
              : plan.monthlyPrice;

          return (
            <div
              key={plan.id}
              id={`pricing-card-${plan.id}`}
              className={`rounded-3xl flex flex-col justify-between transition-all duration-300 relative scroll-mt-28 ${
                isSelected && plan.id === "realtor"
                  ? "bg-[#101726] border-2 border-blue-400 ring-4 ring-blue-500/40 shadow-[0_0_45px_rgba(59,130,246,0.25)] scale-[1.01]"
                  : isPro
                  ? "bg-[#161922] border-2 border-rose-500/80 shadow-[0_0_40px_rgba(225,29,72,0.18)] order-first md:order-none"
                  : isSelected
                  ? "bg-[#141720] border-2 border-indigo-500 ring-2 ring-indigo-500/30 shadow-lg"
                  : "bg-[#12141a] border border-slate-800/80 hover:border-slate-700"
              }`}
            >
              {/* 상단 하이라이트 배너 (모든 카드 높이 통일) */}
              {isSelected && plan.id === "realtor" ? (
                <div className="bg-gradient-to-r from-blue-600 via-indigo-600 to-sky-500 text-white text-xs font-black text-center py-2.5 rounded-t-[22px] tracking-wide shadow-md flex items-center justify-center gap-1.5 animate-pulse">
                  <span>🏢</span>
                  <span>단지 전담 공식 중개 파트너 신청</span>
                </div>
              ) : isPro ? (
                <div className="bg-gradient-to-r from-rose-500 via-rose-600 to-amber-500 text-white text-xs font-black text-center py-2 rounded-t-[22px] tracking-wide shadow-sm">
                  🔥 PRO 심층 분석 플랜
                </div>
              ) : (
                <div className="hidden md:block py-2 text-xs select-none" aria-hidden="true">
                  &nbsp;
                </div>
              )}

              <div className="p-5 sm:p-6 flex-1 flex flex-col justify-between">
                {/* 카드 상단 정보 */}
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-xs font-extrabold text-slate-400">
                      {plan.badge ? plan.badge : "기본 플랜"}
                    </span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 font-semibold">
                      {plan.targetUser.split(" ")[0]}
                    </span>
                  </div>

                  <h3 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                    {plan.name}
                  </h3>
                  <p className="text-xs text-slate-400 mt-1.5 min-h-[36px] md:min-h-[54px] leading-relaxed">
                    {plan.subtitle}
                  </p>

                  {/* 가격 영역 */}
                  <div className="mt-5 pb-5 border-b border-slate-800">
                    {billingCycle === "yearly" && displayPrice > 0 && (
                      <div className="mb-1 flex items-center gap-2 text-sm">
                        <s className="text-slate-500">₩{plan.monthlyPrice.toLocaleString()}</s>
                        <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[11px] font-black text-emerald-400">{yearlyDiscountPct(plan.monthlyPrice, plan.yearlyTotal)}% 할인</span>
                      </div>
                    )}
                    <div className="flex items-baseline gap-1">
                      <span className="text-3xl sm:text-4xl font-black text-white">
                        {displayPrice === 0 ? "무료" : `₩${displayPrice.toLocaleString()}`}
                      </span>
                      {displayPrice > 0 && (
                        <span className="text-xs font-medium text-slate-400">/월</span>
                      )}
                    </div>
                    {displayPrice > 0 ? (
                      <div className="text-[11px] text-slate-400 mt-1">
                        {billingCycle === "yearly"
                          ? `연간 ₩${plan.yearlyTotal.toLocaleString()} 결제`
                          : `월간 ₩${plan.monthlyPrice.toLocaleString()} 결제`}
                      </div>
                    ) : (
                      <div className="text-[11px] text-emerald-400 mt-1 font-semibold">
                        기본 플랜 무료 이용
                      </div>
                    )}
                  </div>

                  {/* CTA 버튼 */}
                  <div className="mt-5">
                    <button
                      type="button"
                      onClick={() => (plan.id === "general" ? onSelectPlan(plan.id, billingCycle) : setApplyPlan(plan.id as PaidPlan))}
                      className={`w-full py-3.5 px-4 rounded-2xl font-black text-xs sm:text-sm transition-all duration-150 flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] ${
                        isPro
                          ? "bg-gradient-to-r from-amber-400 via-amber-300 to-yellow-400 hover:from-amber-300 hover:to-yellow-300 text-slate-950 shadow-lg shadow-amber-400/20 font-black"
                          : plan.id === "general"
                          ? "bg-slate-800 hover:bg-slate-700 text-white border border-slate-700"
                          : plan.id === "realtor"
                          ? "bg-blue-600 hover:bg-blue-500 text-white shadow-md shadow-blue-600/20"
                          : "bg-emerald-600 hover:bg-emerald-500 text-white shadow-md shadow-emerald-600/20"
                      }`}
                    >
                      <span>{plan.id === "general" ? "무료로 시작하기" : member?.plan === plan.id && member.status !== "expired" && member.status !== "canceled" ? "기간 연장 신청" : "구독 신청"}</span>
                      <span>→</span>
                    </button>
                  </div>

                  {/* 라디오 버튼 결제 옵션 (유료 요금제용 미리보기) */}
                  {displayPrice > 0 && (
                    <div className="mt-4 p-3 bg-slate-900/80 rounded-xl border border-slate-800 space-y-2 text-xs">
                      <label
                        className={`flex items-center justify-between p-1.5 rounded-lg cursor-pointer transition-colors ${
                          billingCycle === "yearly" ? "text-amber-300 font-bold" : "text-slate-400"
                        }`}
                        onClick={() => setBillingCycle("yearly")}
                      >
                        <div className="flex items-center gap-2">
                          <input
                            type="radio"
                            name={`billing-${plan.id}`}
                            checked={billingCycle === "yearly"}
                            onChange={() => setBillingCycle("yearly")}
                            className="accent-amber-400 cursor-pointer"
                          />
                        <span className="whitespace-nowrap">연간 요금 ({yearlyDiscountPct(plan.monthlyPrice, plan.yearlyTotal)}% 할인)</span>
                        </div>
                        <span className="text-[11px]">₩{plan.yearlyPricePerMonth.toLocaleString()}/월</span>
                      </label>

                      <label
                        className={`flex items-center justify-between p-1.5 rounded-lg cursor-pointer transition-colors ${
                          billingCycle === "monthly" ? "text-white font-bold" : "text-slate-400"
                        }`}
                        onClick={() => setBillingCycle("monthly")}
                      >
                        <div className="flex items-center gap-2">
                          <input
                            type="radio"
                            name={`billing-${plan.id}`}
                            checked={billingCycle === "monthly"}
                            onChange={() => setBillingCycle("monthly")}
                            className="accent-amber-400 cursor-pointer"
                          />
                        <span>월간 요금</span>
                        </div>
                        <span className="text-[11px]">₩{plan.monthlyPrice.toLocaleString()}/월</span>
                      </label>
                    </div>
                  )}

                  {/* 주요 기능 특징 목록 */}
                  <div className="mt-6 space-y-2.5">
                    <div className="text-[11px] font-extrabold text-slate-400 uppercase tracking-wider mb-2">
                      포함된 핵심 혜택:
                    </div>
                    {plan.features.map((feat, idx) => (
                      <div
                        key={idx}
                        className={`flex items-start gap-2.5 text-xs leading-snug ${
                          feat.planned
                            ? "text-slate-500"
                            : feat.included
                            ? feat.highlight
                              ? "text-amber-200 font-bold"
                              : "text-slate-300"
                            : "text-slate-600 line-through"
                        }`}
                      >
                        <span
                          className={`shrink-0 text-xs ${
                            feat.planned
                              ? "text-slate-600"
                              : feat.included
                              ? feat.highlight
                                ? "text-amber-400"
                                : "text-emerald-400"
                              : "text-slate-600"
                          }`}
                        >
                          {feat.planned ? "·" : feat.included ? "✓" : "✕"}
                        </span>
                        <span>{feat.text}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* 하단 보증 뱃지 */}
                <div className="pt-6 mt-6 border-t border-slate-800/80 text-[11px] text-slate-500 text-center">
                  {plan.id === "general" && "가입 없이 바로 이용"}
                  {plan.id !== "general" && "결제 확인 후 즉시 시작 · 표시된 기능 모두 바로 이용"}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* 요금제 하단 자주 묻는 질문(FAQ) 힌트 */}
      <div className="mt-12 pt-8 border-t border-slate-800/80 max-w-4xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-400">
        <div className="flex items-center gap-2">
          <span>ℹ️</span>
          <span>해지·환불은 이용약관의 결제·청약철회 조항에 따릅니다. 해지해도 남은 기간까지 이용할 수 있습니다.</span>
        </div>
        <div className="flex items-center gap-4">
          <Link href="/terms" className="hover:text-slate-200">이용 안내</Link>
          <span>·</span>
          <Link href="/privacy" className="hover:text-slate-200">개인정보 처리 안내</Link>
          <span>·</span>
          <Link href="/data" className="hover:text-slate-200">데이터 기준</Link>
        </div>
      </div>
      {applyPlan && (
        <MembershipApplyModal key={applyPlan} plan={applyPlan} cycle={billingCycle} open onClose={() => setApplyPlan(null)} />
      )}
    </div>
  );
}
