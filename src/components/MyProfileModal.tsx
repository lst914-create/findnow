"use client";

import { useState } from "react";
import Link from "next/link";
import { UserProfile, UserRole } from "@/types/auth";
import { InquiryBadge } from "@/components/InquiryNotice";
import { isRealAccount, saveStoredUser } from "@/lib/authStore";
import { openWatchlist, useWatchlist } from "@/lib/watchlistStore";
import WithdrawPanel from "@/components/WithdrawPanel";
import TestRolePanel from "@/components/TestRolePanel";
import MembershipStatusCard from "@/components/MembershipStatusCard";
import MembershipApplyModal from "@/components/MembershipApplyModal";
import { PLAN_PRICES, planPriceText, type PaidPlan } from "@/lib/entitlements";
import { useMembership } from "@/lib/membershipClient";

const won = (amount: number) => `₩${amount.toLocaleString("ko-KR")}`;

interface MyProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: UserProfile;
  onUserUpdate: (updatedUser: UserProfile) => void;
  onOpenPricing: () => void;
}

export default function MyProfileModal({
  isOpen,
  onClose,
  currentUser,
  onUserUpdate,
  onOpenPricing,
}: MyProfileModalProps) {
  const { watchlistCount, newsCount } = useWatchlist();
  // 모드: "overview" (내 정보 요약), "upgrade" (등급 변경)
  const [tab, setTab] = useState<"overview" | "upgrade" | "withdraw">("overview");

  // 전환 폼 상태
  const [targetRole, setTargetRole] = useState<UserRole>("premium");
  const [billingCycle, setBillingCycle] = useState<"monthly" | "yearly">("yearly");
  // 유료 등급 신청 창 (결제 신청 + 파트너 자격 검수를 한 화면에서 접수)
  const [applyPlan, setApplyPlan] = useState<PaidPlan | null>(null);

  const [loading, setLoading] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // 실제 권한은 결제가 확인된 멤버십(서버 원장) 기준이다.
  const { member } = useMembership();
  const paidPlan: PaidPlan | null =
    member && (member.status === "active" || member.status === "grace") ? member.plan : null;
  const pendingPlan: PaidPlan | null = member?.status === "pending" ? member.plan : null;
  const currentPlan: UserRole = paidPlan ?? "general";

  if (!isOpen) return null;

  // 등급 변경 실행 함수
  const handleUpgradeRole = (newRole: UserRole) => {
    if (newRole !== "general") {
      // 유료 등급: 결제 신청과 (중개사·학원/식당이면) 파트너 인증을 한 번에 접수한다.
      setApplyPlan(newRole);
      return;
    }
    setLoading(true);
    setTimeout(() => {
      // 일반회원으로 되돌리기 (데모 표시용 등급만 바뀐다)
      const updated: UserProfile = { ...currentUser, role: "general", subscription: undefined };
      saveStoredUser(updated);
      onUserUpdate(updated);
      setLoading(false);
      setToastMsg(`🎉 멤버십이 [${getRoleBadgeName(newRole)}]으로 성공적으로 변경되었습니다!`);
      setTimeout(() => {
        setToastMsg(null);
        setTab("overview");
      }, 1500);
    }, 600);
  };

  function getRoleBadgeName(role: UserRole) {
    switch (role) {
      case "general":
        return "일반 회원";
      case "premium":
        return "PRO 유료 회원";
      case "realtor":
        return "공인중개사 회원";
      case "business":
        return "학원·식당 로컬 파트너";
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/75 backdrop-blur-sm overflow-y-auto animate-in fade-in duration-200 font-sans">
      <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-lg w-full p-6 sm:p-8 shadow-2xl relative border border-slate-200 dark:border-slate-800 my-auto animate-in zoom-in-95 duration-200">
        {/* 닫기 버튼 */}
        <button
          onClick={onClose}
          className="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-300 flex items-center justify-center absolute top-5 right-5 transition-colors cursor-pointer"
          aria-label="닫기"
        >
          ✕
        </button>

        {/* 상단 안내 & 탭 */}
        <div className="mb-6">
          <div className="inline-flex p-1 bg-slate-100 dark:bg-slate-800 rounded-2xl mb-4">
            <button
              type="button"
              onClick={() => setTab("overview")}
              className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                tab === "overview"
                  ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs"
                  : "text-slate-500 dark:text-slate-400 hover:text-slate-900"
              }`}
            >
              내 멤버십 정보
            </button>
            <button
              type="button"
              onClick={() => setTab("upgrade")}
              className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                tab === "upgrade"
                  ? "bg-indigo-600 text-white shadow-xs"
                  : "text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 font-extrabold"
              }`}
            >
              <span>🚀 등급 변경 / 업그레이드</span>
            </button>
          </div>

          <h3 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
            {tab === "overview" ? "마이페이지 & 멤버십 관리" : tab === "withdraw" ? "회원 탈퇴" : "멤버십 등급 변경"}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {tab === "overview"
              ? "현재 이용 중인 회원 등급과 혜택을 확인하고 관리할 수 있습니다."
              : tab === "withdraw"
              ? "탈퇴하면 계정 정보가 바로 삭제돼요."
              : "일반회원에서 PRO 유료회원, 공인중개사, 학원·식당 회원으로 언제든 전환 가능합니다."}
          </p>
        </div>

        {/* 토스트 알림 메시지 */}
        {toastMsg && (
          <div className="mb-5 p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs sm:text-sm font-bold text-center animate-bounce">
            {toastMsg}
          </div>
        )}

        {/* ================= 1. 내 정보 및 멤버십 현황 탭 ================= */}
        {tab === "overview" && (
          <div className="space-y-5">
            {/* 현재 멤버십 카드 */}
            <div className="p-5 rounded-2xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white border border-indigo-900/50 relative overflow-hidden shadow-md">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-bold text-indigo-300">현재 이용 중인 플랜</span>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-black bg-indigo-500/30 text-indigo-200 border border-indigo-400/30">
                  {getRoleBadgeName(currentUser.role)}
                </span>
              </div>

              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-white/10 flex items-center justify-center text-2xl">
                  {currentUser.role === "premium"
                    ? "⭐"
                    : currentUser.role === "realtor"
                    ? "🏢"
                    : currentUser.role === "business"
                    ? "🏫"
                    : "👤"}
                </div>
                <div>
                  <h4 className="text-lg font-black">{currentUser.name}님</h4>
                  <p className="text-xs text-slate-400">{currentUser.email}</p>
                </div>
              </div>

              {/* 유료 구독 만료일 또는 파트너 정보 */}
              <div className="mt-4 pt-3 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-xs text-slate-300">
                {currentUser.role === "premium" && (
                  <>
                    <span className="break-keep">회원 유형: PRO</span>
                    <span className="text-amber-400 font-bold whitespace-nowrap self-start sm:self-auto">이용 기간은 아래 멤버십에서 확인</span>
                  </>
                )}
                {currentUser.role === "realtor" && (
                  <>
                    <span className="break-keep">등록 상호: {currentUser.realtorInfo?.agencyName}</span>
                    <span className="text-amber-400 font-bold whitespace-nowrap self-start sm:self-auto">인증 상태는 파트너 센터에서 확인</span>
                  </>
                )}
                {currentUser.role === "business" && (
                  <>
                    <span className="break-keep">등록 사업장: {currentUser.businessInfo?.businessName}</span>
                    <span className="text-amber-400 font-bold whitespace-nowrap self-start sm:self-auto">노출 상태는 파트너 센터에서 확인</span>
                  </>
                )}
                {currentUser.role === "general" && (
                  <>
                    <span className="text-slate-400">무료 플랜 이용 중</span>
                    <button
                      onClick={() => setTab("upgrade")}
                      className="text-amber-300 hover:underline font-extrabold"
                    >
                      유료 요금제 보기 →
                    </button>
                  </>
                )}
              </div>
            </div>

            <TestRolePanel />

            {/* 결제가 확인된 멤버십 (서버 원장 기준) */}
            <MembershipStatusCard onApply={() => setTab("upgrade")} />

            <Link
              href="/inquiries"
              onClick={onClose}
              className="flex w-full items-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-black text-slate-800 hover:bg-slate-50"
            >
              📩 내 문의함 <InquiryBadge /> <span className="ml-auto text-xs font-bold text-slate-400">보낸 상담과 답변 보기 →</span>
            </Link>

            <button
              type="button"
              onClick={() => { onClose(); openWatchlist(); }}
              className="flex w-full items-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-black text-slate-800 hover:bg-slate-50"
            >
              ❤️ 관심 단지 {watchlistCount}
              {newsCount > 0 && <span className="rounded-full bg-amber-300 px-1.5 py-0.5 text-[11px] leading-none text-slate-900">새 거래 {newsCount}</span>}
              <span className="ml-auto text-xs font-bold text-slate-400">저장한 단지와 새 거래 보기 →</span>
            </button>

            {(currentUser.role === "realtor" || currentUser.role === "business") && (
              <Link
                href={currentUser.role === "realtor" ? "/dashboard/realtor" : "/dashboard/merchant"}
                onClick={onClose}
                className="flex w-full items-center justify-center gap-2 rounded-2xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-black text-blue-700 hover:bg-blue-100"
              >
                {currentUser.role === "realtor" ? "공인중개사 파트너센터로 이동하기" : "상권 파트너센터로 이동하기"} →
              </Link>
            )}

            {/* 하단 액션 버튼 */}
            <div className="flex gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setTab("upgrade")}
                className="flex-1 py-3 px-4 rounded-2xl font-black text-xs sm:text-sm bg-indigo-600 hover:bg-indigo-500 text-white shadow-md shadow-indigo-500/25 transition-all cursor-pointer flex items-center justify-center gap-1.5"
              >
                <span>멤버십 등급 변경하기</span>
                <span>→</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenPricing();
                }}
                className="py-3 px-4 rounded-2xl font-bold text-xs bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
              >
                요금제 전체 비교
              </button>
            </div>
            {isRealAccount(currentUser) && (
              <div className="pt-2 text-right">
                <button
                  type="button"
                  onClick={() => setTab("withdraw")}
                  className="text-xs font-semibold text-slate-400 underline-offset-2 hover:text-rose-600 hover:underline"
                >
                  회원 탈퇴
                </button>
              </div>
            )}
          </div>
        )}

        {tab === "withdraw" && isRealAccount(currentUser) && (
          <WithdrawPanel
            user={currentUser}
            hasPaidMembership={Boolean(member && ["pending", "active", "grace"].includes(member.status))}
            onCancel={() => setTab("overview")}
            onDone={() => {
              setTab("overview");
              onClose();
            }}
          />
        )}

        {/* ================= 2. 등급 변경 / 업그레이드 탭 ================= */}
        {tab === "upgrade" && (
          <div className="space-y-4">
            <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2.5 text-[11px] leading-relaxed text-indigo-950">
              유료 등급은 결제 신청과 함께 바로 접수돼요. <b>공인중개사·학원/식당</b>은 파트너 인증 정보도 같은
              화면에서 한 번에 입력하면 되고, 결제와 자격 검수가 끝나면 함께 적용돼요.
            </div>
            {pendingPlan && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11px] font-bold leading-relaxed text-amber-950">
                {getRoleBadgeName(pendingPlan)} 신청이 접수돼 결제를 기다리고 있어요.{" "}
                <a href="/membership/payment" className="underline">결제하기 →</a>
              </div>
            )}
            <div className="text-xs font-bold text-slate-700 dark:text-slate-300">
              변경하고자 하는 회원 등급을 선택하세요:
            </div>

            {/* 변경 대상 4대 회원 카드 */}
            <div className="grid grid-cols-2 gap-2">
              {[
                {
                  id: "general" as UserRole,
                  name: "일반 회원",
                  desc: "무료 이용",
                  icon: "👤",
                  price: "₩0",
                },
                {
                  id: "premium" as UserRole,
                  name: "PRO 유료회원",
                  desc: "심층 분석 & 가격 알림",
                  icon: "⭐",
                  price: planPriceText("premium"),
                },
                {
                  id: "realtor" as UserRole,
                  name: "공인중개사",
                  desc: "단지 대표 중개사 · 파트너 인증 포함",
                  icon: "🏢",
                  price: planPriceText("realtor"),
                },
                {
                  id: "business" as UserRole,
                  name: "학원 및 식당",
                  desc: "로컬 상권 홍보 · 파트너 인증 포함",
                  icon: "🏫🍽️",
                  price: planPriceText("business"),
                },
              ].map((item) => {
                const isSelected = targetRole === item.id;
                const isCurrent = currentPlan === item.id;
                const isPending = pendingPlan === item.id;

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTargetRole(item.id)}
                    className={`p-3 rounded-2xl border text-left transition-all relative cursor-pointer ${
                      isSelected
                        ? "bg-indigo-50/80 dark:bg-indigo-950/70 border-indigo-600 ring-2 ring-indigo-500/30"
                        : "bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 hover:border-slate-300"
                    }`}
                  >
                    {(isCurrent || isPending) && (
                      <span className={`absolute top-2 right-2 text-[10px] font-extrabold px-1.5 py-0.2 rounded-md text-white ${isPending ? "bg-amber-500" : "bg-slate-700"}`}>
                        {isPending ? "신청 중" : "현재 등급"}
                      </span>
                    )}
                    <div className="text-xl mb-1">{item.icon}</div>
                    <div className="text-xs font-black text-slate-900 dark:text-white flex items-center gap-1">
                      <span>{item.name}</span>
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 break-keep">{item.desc}</div>
                    <div className="text-[11px] mt-0.5">
                      <span className="font-bold text-indigo-600 dark:text-indigo-400">{item.price.split(" · ").map((part) => <span key={part} className="block whitespace-nowrap">{part}</span>)}</span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* 유료 등급 선택 시 결제 주기 선택 */}
            {targetRole !== "general" && (
              <div className="p-3 bg-amber-50 dark:bg-amber-950/30 rounded-2xl border border-amber-200 dark:border-amber-800 text-xs space-y-2">
                <div className="font-bold text-amber-950 dark:text-amber-200 flex items-center justify-between">
                  <span>결제 옵션 선택</span>
                  <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-extrabold">
                    연간 결제 시 월{" "}
                    {won(PLAN_PRICES[targetRole].monthly - Math.round(PLAN_PRICES[targetRole].yearly / 12))} 절약
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setBillingCycle("yearly")}
                    className={`p-2.5 rounded-xl border text-left font-bold transition-all cursor-pointer ${
                      billingCycle === "yearly"
                        ? "bg-amber-400 text-slate-950 border-amber-400 shadow-xs"
                        : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                    }`}
                  >
                    <div>연간 결제 (추천)</div>
                    <div className="text-[11px] opacity-90">
                      {won(Math.round(PLAN_PRICES[targetRole].yearly / 12))}/월 ({won(PLAN_PRICES[targetRole].yearly)}/년)
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setBillingCycle("monthly")}
                    className={`p-2.5 rounded-xl border text-left font-bold transition-all cursor-pointer ${
                      billingCycle === "monthly"
                        ? "bg-slate-900 text-white border-slate-900 shadow-xs"
                        : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                    }`}
                  >
                    <div>월간 결제</div>
                    <div className="text-[11px] opacity-90">{won(PLAN_PRICES[targetRole].monthly)}/월</div>
                  </button>
                </div>
              </div>
            )}

            {/* 파트너 등급: 다음 화면에서 결제 신청과 파트너 인증을 함께 입력한다 */}
            {(targetRole === "realtor" || targetRole === "business") && (
              <div className="p-3 bg-blue-50/70 dark:bg-blue-950/40 rounded-2xl border border-blue-200 dark:border-blue-900/60 text-xs leading-relaxed text-blue-950 dark:text-blue-100">
                <div className="font-extrabold">
                  {targetRole === "realtor" ? "🏢 공인중개사 파트너 인증 함께 진행" : "🏫🍽️ 학원·식당 파트너 인증 함께 진행"}
                </div>
                <p className="mt-1 text-[11px] text-blue-900/80 dark:text-blue-200/80">
                  다음 화면에서{" "}
                  {targetRole === "realtor" ? "중개사무소 정보와 중개등록번호" : "상호와 사업자 정보"}, 파트너센터 로그인
                  비밀번호를 한 번에 입력해요. 따로 파트너 인증을 신청할 필요가 없어요.
                </p>
              </div>
            )}

            {/* 변경 실행 버튼 */}
            {(() => {
              const isCurrent =
                targetRole === "general" ? currentPlan === "general" && currentUser.role === "general" : currentPlan === targetRole;
              const isPending = targetRole !== "general" && pendingPlan === targetRole;
              const blocked = loading || isCurrent || isPending;
              return (
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => handleUpgradeRole(targetRole)}
                    disabled={blocked}
                    className={`w-full py-3.5 rounded-2xl font-black text-sm transition-all shadow-md ${
                      blocked
                        ? "bg-slate-200 text-slate-400 cursor-not-allowed"
                        : "bg-indigo-600 hover:bg-indigo-500 text-white shadow-indigo-500/25 cursor-pointer"
                    }`}
                  >
                    {loading
                      ? "등급 변경 처리 중..."
                      : isCurrent
                      ? "현재 이미 이용 중인 등급입니다"
                      : isPending
                      ? "신청 접수됨 · 결제를 기다리고 있어요"
                      : targetRole === "general"
                      ? "일반 회원으로 변경"
                      : targetRole === "premium"
                      ? "PRO 구독 신청하기 →"
                      : "결제 신청 + 파트너 인증 한 번에 진행 →"}
                  </button>
                </div>
              );
            })()}
          </div>
        )}
      </div>

      {applyPlan && (
        <MembershipApplyModal
          key={`${applyPlan}-${billingCycle}`}
          plan={applyPlan}
          cycle={billingCycle}
          open
          onClose={() => setApplyPlan(null)}
        />
      )}
    </div>
  );
}
