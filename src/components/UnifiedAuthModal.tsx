"use client";

import { useEffect, useState } from "react";
import { UserRole, UserProfile } from "@/types/auth";
import { saveStoredUser, DEMO_ACCOUNTS, DEMO_PREVIEW_ENABLED, getCachedProviders, isRealAccount, startSocialLogin, syncServerSession, type AuthProviders } from "@/lib/authStore";
import { refreshMembership } from "@/lib/membershipClient";
import { resumePendingPlan, savePendingPlan } from "@/lib/pendingPlan";
import PricingSection from "./PricingSection";

interface UnifiedAuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialMode?: "login" | "signup" | "pricing";
  initialRole?: UserRole;
  onAuthSuccess?: (user: UserProfile) => void;
}

export default function UnifiedAuthModal({
  isOpen,
  onClose,
  initialMode = "login",
  initialRole = "general",
  onAuthSuccess,
}: UnifiedAuthModalProps) {
  // 모드: "login" (로그인), "signup" (회원가입), "pricing" (요금제 선택)
  const [mode, setMode] = useState<"login" | "signup" | "pricing">(initialMode);
  const [selectedRole, setSelectedRole] = useState<UserRole>(initialRole);
  const [billingCycle, setBillingCycle] = useState<"monthly" | "yearly">("yearly");

  // 로그인 폼 State
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");

  // 회원가입 공통 폼 State
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");


  const [loading, setLoading] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [providers, setProviders] = useState<AuthProviders | null>(() => getCachedProviders());

  // 카카오·네이버로 이동하려고 켠 '처리 중' 표시가 남지 않게 한다:
  // 창을 다시 열 때, 그리고 뒤로 가기로 이 페이지가 캐시에서 되살아날 때 풀어 준다.
  useEffect(() => {
    if (isOpen) setLoading(false);
  }, [isOpen]);
  useEffect(() => {
    const onPageShow = () => setLoading(false);
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, []);

  useEffect(() => {
    if (!isOpen || providers) return;
    syncServerSession().then((data) => setProviders(data.providers)).catch(() => undefined);
  }, [isOpen, providers]);

  if (!isOpen) return null;

  const finishLogin = (user: UserProfile, message: string) => {
    saveStoredUser(user);
    // 계정에 연결된 유료 권한(관리자 무료 부여 등)과 등급을 서버 기준으로 다시 맞춘다
    if (isRealAccount(user)) void refreshMembership().then(() => syncServerSession()).catch(() => undefined);
    setSuccessMsg(message);
    if (onAuthSuccess) onAuthSuccess(user);
    setTimeout(() => {
      setSuccessMsg(null);
      onClose();
      // 멤버십 신청 중에 로그인했다면 그 신청 창을 다시 연다 (저장된 요금제가 없으면 아무 일도 없다)
      resumePendingPlan();
    }, 1300);
  };

  const postEmail = async (payload: Record<string, string>) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const response = await fetch("/api/auth/email", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify(payload) });
      const data = (await response.json().catch(() => ({}))) as { user?: UserProfile; error?: string };
      if (!response.ok || !data.user) {
        setErrorMsg(data.error || "잠시 후 다시 시도해 주세요.");
        return null;
      }
      return data.user;
    } catch {
      setErrorMsg("네트워크 연결을 확인해 주세요.");
      return null;
    } finally {
      setLoading(false);
    }
  };

  // 데모 계정 원클릭 로그인
  const handleQuickDemoLogin = (role: UserRole) => {
    setLoading(true);
    setTimeout(() => {
      const demoUser = DEMO_ACCOUNTS[role];
      saveStoredUser(demoUser);
      setLoading(false);
      setSuccessMsg(`🎉 ${demoUser.name} (${getRoleBadgeName(role)}) 계정으로 로그인되었습니다!`);
      if (onAuthSuccess) onAuthSuccess(demoUser);
      setTimeout(() => {
        setSuccessMsg(null);
        onClose();
      }, 1200);
    }, 400);
  };

  // 카카오·네이버 간편 로그인·가입: 각 회사 로그인 화면으로 이동했다가 돌아온다.
  const handleSocialLogin = (provider: "kakao" | "naver") => {
    if (providers && !providers[provider]) {
      setErrorMsg(provider === "kakao" ? "카카오 로그인을 준비하고 있습니다. 이메일로 가입해 주세요." : "네이버 로그인을 준비하고 있습니다. 카카오나 이메일로 가입해 주세요.");
      return;
    }
    setLoading(true);
    // 이동이 막히거나 늦어도 버튼이 계속 잠기지 않게
    window.setTimeout(() => setLoading(false), 8000);
    // 회원가입 탭에서 유료 유형을 골랐다면, 돌아온 뒤 바로 신청·결제 창을 이어서 연다
    // (멤버십 신청 창에서 로그인하러 온 경우엔 이미 이어갈 요금제가 저장돼 있으니 그대로 둔다)
    if (mode === "signup" && selectedRole !== "general") savePendingPlan(selectedRole, billingCycle);
    startSocialLogin(provider);
  };

  // 이메일 로그인 제출
  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loginEmail || !loginPassword) {
      setErrorMsg("이메일과 비밀번호를 입력해 주세요.");
      return;
    }
    const user = await postEmail({ mode: "login", email: loginEmail, password: loginPassword });
    if (user) finishLogin(user, `환영합니다, ${user.name}님!`);
  };

  // 이메일 회원가입 제출. 계정은 일반 회원으로 만들고, 유료·파트너 등급은 결제·인증 뒤에 열린다.
  const handleSignUpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !email || !password) {
      setErrorMsg("이름, 이메일, 비밀번호를 모두 입력해 주세요.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setErrorMsg("이메일 주소를 정확히 입력해 주세요. (예: name@example.com)");
      return;
    }
    if (password.length < 8) {
      setErrorMsg("비밀번호는 8자 이상으로 정해 주세요.");
      return;
    }
    const user = await postEmail({ mode: "signup", email, password, name, phone });
    if (!user) return;
    if (selectedRole === "general") {
      finishLogin(user, `🎉 가입이 완료되었습니다. ${user.name}님, 환영합니다!`);
      return;
    }
    // 유료 유형: 가입이 끝나면 이 창을 닫고 같은 정보로 멤버십 신청·결제 창을 바로 연다
    saveStoredUser(user);
    void refreshMembership().then(() => syncServerSession()).catch(() => undefined);
    if (onAuthSuccess) onAuthSuccess(user);
    savePendingPlan(selectedRole, billingCycle);
    onClose();
    resumePendingPlan();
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
        return "학원·식당 회원";
    }
  }

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 pt-6 pb-28 sm:p-5 bg-black/75 backdrop-blur-sm overflow-y-auto animate-in fade-in duration-200">
      {/* 1. 요금제 안내 풀 뷰 모드 */}
      {mode === "pricing" ? (
        <div className="w-full max-w-7xl my-auto pb-24 sm:pb-8 animate-in zoom-in-95 duration-200">
          <PricingSection
            selectedRole={selectedRole}
            showCloseButton={true}
            onClose={onClose}
            onSelectPlan={(role, cycle) => {
              setSelectedRole(role);
              setBillingCycle(cycle);
              setMode("signup");
            }}
          />
        </div>
      ) : (
        /* 2. 로그인 및 회원가입 모달 모드 */
        <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-lg w-full p-6 pb-10 sm:p-8 shadow-2xl relative border border-slate-200 dark:border-slate-800 my-auto animate-in zoom-in-95 duration-200 font-sans">
          {/* 닫기 버튼 */}
          <button
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-300 flex items-center justify-center absolute top-5 right-5 transition-colors cursor-pointer"
            aria-label="닫기"
          >
            ✕
          </button>

          {errorMsg && (
            <div role="alert" className="mb-5 mr-10 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-bold leading-relaxed text-rose-700">
              {errorMsg}
            </div>
          )}

          {/* 성공 알림 토스트 */}
          {successMsg && (
            <div className="mb-5 p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-sm font-bold text-center animate-bounce">
              {successMsg}
            </div>
          )}

          {/* 상단 탭: 로그인 vs 회원가입 vs 요금제 보기 */}
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-4 mb-6">
            <div className="inline-flex p-1 bg-slate-100 dark:bg-slate-800 rounded-2xl">
              <button
                type="button"
                onClick={() => { setMode("login"); setErrorMsg(null); }}
                className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                  mode === "login"
                    ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs"
                    : "text-slate-500 dark:text-slate-400 hover:text-slate-900"
                }`}
              >
                로그인
              </button>
              <button
                type="button"
                onClick={() => { setMode("signup"); setErrorMsg(null); }}
                className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                  mode === "signup"
                    ? "bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-xs"
                    : "text-slate-500 dark:text-slate-400 hover:text-slate-900"
                }`}
              >
                회원가입
              </button>
            </div>

            <button
              type="button"
              onClick={() => setMode("pricing")}
              className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1 cursor-pointer"
            >
              <span>💎 요금제 전체 비교</span>
              <span>→</span>
            </button>
          </div>

          {/* ======================= 로그인 뷰 ======================= */}
          {mode === "login" && (
            <div className="space-y-5">
              <div>
                <h3 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                  찾아줘에 오신 것을 환영합니다
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  부동산 정보 탐색과 맞춤 실거래 알림을 시작해보세요.
                </p>
              </div>

              {/* 이메일 로그인 폼 */}
              <form onSubmit={handleLoginSubmit} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    이메일 주소
                  </label>
                  <input
                    type="email"
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="name@example.com"
                    required
                    className="w-full px-4 py-3 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    비밀번호
                  </label>
                  <input
                    type="password"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="••••••••"
                    required
                    className="w-full px-4 py-3 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3.5 rounded-2xl font-black text-sm bg-indigo-600 hover:bg-indigo-500 text-white shadow-lg shadow-indigo-500/25 transition-all cursor-pointer disabled:opacity-50"
                >
                  {loading ? "로그인 중..." : "이메일로 로그인"}
                </button>
              </form>

              {/* 구분선 */}
              <div className="relative text-center my-4">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-slate-200 dark:border-slate-800" />
                </div>
                <span className="relative px-3 bg-white dark:bg-slate-900 text-xs text-slate-400 font-semibold">
                  또는 SNS 3초 간편 로그인
                </span>
              </div>

              {/* 소셜 로그인 버튼들 */}
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => handleSocialLogin("kakao")}
                  disabled={loading}
                  className="w-full py-3 px-4 rounded-2xl font-bold text-xs bg-[#FEE500] hover:bg-[#FADA0A] text-[#191919] flex items-center justify-center gap-2 cursor-pointer shadow-xs active:scale-[0.99] transition-all disabled:opacity-60"
                >
                  <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                    <path d="M12 3c-5.523 0-10 3.582-10 8 0 2.828 1.838 5.309 4.62 6.702l-1.18 4.364c-.105.388.337.697.666.467l5.148-3.418c.245.02.493.033.746.033 5.523 0 10-3.582 10-8s-4.477-8-10-8z" />
                  </svg>
                  <span>카카오로 3초 만에 시작하기</span>
                  {providers && !providers.kakao && <span className="text-[10px] font-bold opacity-60">(준비 중)</span>}
                </button>
                <button
                  type="button"
                  onClick={() => handleSocialLogin("naver")}
                  disabled={loading}
                  className="w-full py-3 px-4 rounded-2xl font-bold text-xs bg-[#03C75A] hover:bg-[#02b351] text-white flex items-center justify-center gap-2 cursor-pointer shadow-xs active:scale-[0.99] transition-all disabled:opacity-60"
                >
                  <span className="font-black text-sm leading-none">N</span>
                  <span>네이버로 시작하기</span>
                  {providers && !providers.naver && <span className="text-[10px] font-bold opacity-80">(준비 중)</span>}
                </button>
                <p className="text-center text-[11px] text-slate-400">처음이면 자동으로 가입됩니다. 동의한 이름·이메일만 받아요.</p>
              </div>

              {DEMO_PREVIEW_ENABLED && (
              <div className="bg-slate-50 dark:bg-slate-800/60 p-3.5 rounded-2xl border border-slate-200/70 dark:border-slate-700/60">
                <div className="text-[11px] font-extrabold text-slate-600 dark:text-slate-300 mb-2 flex items-center justify-between">
                  <span>👀 회원 유형별 화면 미리보기</span>
                  <span className="text-[10px] text-slate-400 font-bold">로그인 아님 · 이 브라우저에만</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleQuickDemoLogin("general")}
                    className="p-2 rounded-xl bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 hover:border-indigo-400 transition-all text-left flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>👤</span>
                    <span>일반 회원</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleQuickDemoLogin("premium")}
                    className="p-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-100 transition-all text-left flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>⭐</span>
                    <span>PRO 유료회원</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleQuickDemoLogin("realtor")}
                    className="p-2 rounded-xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 text-xs font-bold text-blue-700 dark:text-blue-300 hover:bg-blue-100 transition-all text-left flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>🏢</span>
                    <span>공인중개사</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleQuickDemoLogin("business")}
                    className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 transition-all text-left flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>🏫🍽️</span>
                    <span>학원·식당회원</span>
                  </button>
                </div>
              </div>
              )}

            </div>
          )}

          {/* ======================= 회원가입 뷰 (4개 유형) ======================= */}
          {mode === "signup" && (
            <div className="space-y-5">
              <div>
                <h3 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                  회원 유형을 선택해주세요
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  활동 목적에 맞는 회원 유형을 선택하시면 최적화된 혜택이 적용됩니다.
                </p>
              </div>

              {/* 4대 회원 유형 선택 카드 탭 */}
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
                    name: "유료 회원",
                    desc: "PRO 투자자",
                    icon: "⭐",
                    price: "월 ₩12,900 · 연 ₩9,900/월",
                    badge: "인기🔥",
                  },
                  {
                    id: "realtor" as UserRole,
                    name: "공인중개사",
                    desc: "단지 대표 중개사",
                    icon: "🏢",
                    price: "₩39,000/월",
                  },
                  {
                    id: "business" as UserRole,
                    name: "학원 및 식당",
                    desc: "로컬 상권 홍보",
                    icon: "🏫🍽️",
                    price: "₩23,000/월",
                  },
                ].map((item) => {
                  const isCur = selectedRole === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedRole(item.id)}
                      className={`p-3 rounded-2xl border text-left transition-all cursor-pointer relative ${
                        isCur
                          ? "bg-indigo-50/80 dark:bg-indigo-950/70 border-indigo-600 ring-2 ring-indigo-500/30"
                          : "bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 hover:border-slate-300"
                      }`}
                    >
                      {item.badge && (
                        <span className="absolute top-2 right-2 text-[10px] font-extrabold px-1.5 py-0.2 rounded-md bg-rose-500 text-white">
                          {item.badge}
                        </span>
                      )}
                      <div className="text-xl mb-1">{item.icon}</div>
                      <div className="text-xs font-black text-slate-900 dark:text-white">
                        {item.name}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {item.desc} · <span className="font-bold text-indigo-600 dark:text-indigo-400">{item.price}</span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* 선택된 유형 혜택 요약 칩 */}
              <div className="p-3 bg-indigo-50/60 dark:bg-indigo-950/40 rounded-2xl border border-indigo-100 dark:border-indigo-900/60 text-xs">
                <div className="font-bold text-indigo-950 dark:text-indigo-200 flex items-center justify-between">
                  <span>선택된 혜택: {getRoleBadgeName(selectedRole)}</span>
                  <button
                    type="button"
                    onClick={() => setMode("pricing")}
                    className="text-[11px] text-indigo-600 dark:text-indigo-400 underline font-bold"
                  >
                    상세 요금제 보기
                  </button>
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                  {selectedRole === "general" && "✓ 전국 실거래가 조회 및 청약 캘린더 기본 열람 (무료)"}
                  {selectedRole === "premium" && "✓ 저장된 기간의 거래 분석 + 정비사업 시뮬레이션 + 심층 리포트 PDF 저장"}
                  {selectedRole === "realtor" && "✓ 단지 상세페이지 대표 중개사무소 노출 + 무제한 매물 등록 + 1:1 상담 연결"}
                  {selectedRole === "business" && "✓ 단지 상세페이지 내 '우리동네 대표 학원·맛집' 우선 노출 + 쿠폰 발행"}
                </div>
              </div>

              {/* SNS 3초 간편가입 버튼 (카카오, 네이버) */}
              <div className="space-y-2 pt-1">
                <div className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <span>SNS 3초 간편가입</span>
                  <span className="text-[10px] text-indigo-600 dark:text-indigo-400 font-extrabold bg-indigo-50 dark:bg-indigo-950/70 px-2 py-0.5 rounded-full">
                    비밀번호 없이 가입
                  </span>
                </div>

                {/* 카카오 간편가입 */}
                <button
                  type="button"
                  onClick={() => handleSocialLogin("kakao")}
                  disabled={loading}
                  className="w-full py-3.5 px-4 rounded-2xl font-black text-xs sm:text-sm bg-[#FEE500] hover:bg-[#FADA0A] text-[#191919] flex items-center justify-center gap-2 cursor-pointer shadow-xs hover:shadow-md active:scale-[0.99] transition-all"
                >
                  <svg className="w-4 h-4 fill-current shrink-0" viewBox="0 0 24 24">
                    <path d="M12 3c-5.523 0-10 3.582-10 8 0 2.828 1.838 5.309 4.62 6.702l-1.18 4.364c-.105.388.337.697.666.467l5.148-3.418c.245.02.493.033.746.033 5.523 0 10-3.582 10-8s-4.477-8-10-8z" />
                  </svg>
                  <span>카카오로 3초 간편가입</span>
                  {providers && !providers.kakao && <span className="text-[10px] font-bold opacity-60">(준비 중)</span>}
                </button>

                {/* 네이버 간편가입 */}
                <button
                  type="button"
                  onClick={() => handleSocialLogin("naver")}
                  disabled={loading}
                  className="w-full py-3 px-4 rounded-2xl font-bold text-xs bg-[#03C75A] hover:bg-[#02b351] text-white flex items-center justify-center gap-1.5 cursor-pointer shadow-xs active:scale-[0.99] transition-all disabled:opacity-60"
                >
                  <span className="font-black text-sm leading-none">N</span>
                  <span>네이버로 간편가입</span>
                  {providers && !providers.naver && <span className="text-[10px] font-bold opacity-80">(준비 중)</span>}
                </button>
                {selectedRole !== "general" && (
                  <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                    가입이 끝나면 바로 {getRoleBadgeName(selectedRole)} 신청{selectedRole === "premium" ? "" : "·파트너 인증"}과 결제로 이어져요. 결제가 끝나면 바로 이용할 수 있어요.
                  </p>
                )}
              </div>

              {/* 구분선 */}
              <div className="relative text-center my-2">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-slate-200 dark:border-slate-800" />
                </div>
                <span className="relative px-3 bg-white dark:bg-slate-900 text-[11px] text-slate-400 font-semibold">
                  또는 이메일 정보 직접 입력 가입
                </span>
              </div>

              {/* 회원가입 입력 폼 */}
              <form onSubmit={handleSignUpSubmit} className="space-y-3">
                {/* 1. 공통 기본 정보 */}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      이름 (대표자명)
                    </label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="홍길동"
                      required
                      className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      휴대폰 번호
                    </label>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="010-1234-5678"
                      className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    이메일 주소 (아이디)
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="user@example.com"
                    required
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    비밀번호 설정
                  </label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="8자 이상 입력"
                    required
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                {/* 제출 버튼 */}
                {errorMsg && (
                  <p role="alert" className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">{errorMsg}</p>
                )}
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full mt-3 mb-2 py-3.5 rounded-2xl font-black text-sm bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 text-white shadow-lg shadow-indigo-500/25 transition-all cursor-pointer disabled:opacity-50"
                >
                  {loading ? "가입 처리 중..." : selectedRole === "general" ? "이메일로 가입하기" : "가입하고 결제하기"}
                </button>
                <div className="h-4 sm:h-0" />
              </form>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
