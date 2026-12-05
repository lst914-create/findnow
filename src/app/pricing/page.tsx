"use client";

import { useState, useEffect, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { UserRole } from "@/types/auth";
import PricingSection from "@/components/PricingSection";
import UnifiedAuthModal from "@/components/UnifiedAuthModal";

function PricingContent() {
  const searchParams = useSearchParams();
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [selectedRole, setSelectedRole] = useState<UserRole>("premium");

  useEffect(() => {
    const roleParam = searchParams.get("role") as UserRole | null;
    if (roleParam && ["general", "premium", "realtor", "business"].includes(roleParam)) {
      setSelectedRole(roleParam);
      // URL로 전달된 플랜 위치로 부드럽게 스크롤
      const timer = setTimeout(() => {
        const el = document.getElementById(`pricing-card-${roleParam}`);
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      }, 150);
      return () => clearTimeout(timer);
    }
  }, [searchParams]);

  const handleSelectPlan = (role: UserRole) => {
    setSelectedRole(role);
    setAuthModalOpen(true);
  };

  return (
    <div className="min-h-screen bg-[#090b0e] text-white font-sans flex flex-col">
      {/* GNB Header */}
      <header className="h-16 bg-[#0c0e12]/90 backdrop-blur-md border-b border-slate-800 px-4 sm:px-6 sticky top-0 z-40">
        <div className="max-w-7xl mx-auto h-full flex items-center justify-between">
          <div className="flex items-center gap-6">
            <Link href="/" className="flex items-center gap-2 group">
              <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-br from-brand-500 to-brand-600 flex items-center justify-center shadow-lg shadow-brand-500/25 group-hover:shadow-brand-500/40 transition-shadow">
                <span className="text-white text-base sm:text-lg font-bold">F</span>
              </div>
              <span className="text-lg sm:text-xl font-bold gradient-text">찾아줘</span>
            </Link>

            <nav className="hidden md:flex items-center gap-1 text-sm font-semibold text-slate-300">
              <Link href="/search" className="px-3 py-1.5 rounded-lg hover:text-white hover:bg-slate-800 transition-colors">
                🏢 아파트 찾기
              </Link>
              <Link href="/redevelopment" className="px-3 py-1.5 rounded-lg hover:text-white hover:bg-slate-800 transition-colors">
                🔨 재개발
              </Link>
              <Link href="/subscriptions" className="px-3 py-1.5 rounded-lg hover:text-white hover:bg-slate-800 transition-colors">
                🏗️ 분양·청약
              </Link>
              <Link href="/regional" className="px-3 py-1.5 rounded-lg hover:text-white hover:bg-slate-800 transition-colors">
                📍 지역정보
              </Link>
              <Link href="/community" className="px-3 py-1.5 rounded-lg hover:text-white hover:bg-slate-800 transition-colors">
                💬 커뮤니티
              </Link>
            </nav>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => {
                setSelectedRole("general");
                setAuthModalOpen(true);
              }}
              className="px-4 py-2 text-sm font-semibold text-slate-300 hover:text-white transition-colors cursor-pointer"
            >
              로그인
            </button>
            <button
              onClick={() => {
                setSelectedRole("premium");
                setAuthModalOpen(true);
              }}
              className="px-4 py-2 rounded-xl text-sm font-bold bg-amber-400 hover:bg-amber-300 text-slate-950 transition-all shadow-sm cursor-pointer"
            >
              회원가입
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl mx-auto px-4 sm:px-6 py-10 w-full">
        <PricingSection onSelectPlan={handleSelectPlan} selectedRole={selectedRole} />

        <section className="mt-10 rounded-3xl border border-slate-800 bg-[#10141d] p-5 text-white sm:p-8" aria-labelledby="revenue-models-title">
          <div className="max-w-3xl">
            <p className="text-xs font-black tracking-[0.16em] text-cyan-300">REVENUE MODEL</p>
            <h2 id="revenue-models-title" className="mt-2 text-2xl font-black sm:text-3xl">무료 탐색으로 신뢰를 쌓고, 필요한 곳에서 수익화합니다</h2>
            <p className="mt-3 text-sm leading-6 text-slate-300">현재 결제·광고 판매·제휴 전환 추적은 연결 전입니다. 아래는 요금제와 서비스 화면에 적용할 운영 기준이며, 실제 제공이 시작되면 표시와 동의 절차를 먼저 안내합니다.</p>
          </div>

          <div className="mt-7 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { icon: "📊", title: "개인 PRO 구독", placement: "단지 상세 분석", model: "월·연 정기구독", detail: "장기 가격 흐름과 심층 비교처럼 반복적으로 쓰는 분석을 유료 혜택으로 구성합니다.", state: "요금안 준비 · 결제 미연결", color: "border-rose-400/25 bg-rose-400/5" },
              { icon: "🏢", title: "중개사 리드·광고", placement: "단지·정비구역 상세", model: "지역 입점료 또는 유효 상담 과금", detail: "인증 여부와 광고 표시를 분리하고, 문의는 이용자가 선택해 전달하도록 설계합니다.", state: "파트너 센터 미리보기", color: "border-blue-400/25 bg-blue-400/5" },
              { icon: "📍", title: "로컬 파트너", placement: "상권·학군·지역정보", model: "지역·업종 단위 월 광고", detail: "점포 등록 정보와 유료 홍보를 구분하고, 쿠폰·체험 프로모션으로 방문을 연결합니다.", state: "파트너 센터 미리보기", color: "border-emerald-400/25 bg-emerald-400/5" },
              { icon: "🤝", title: "금융·생활 제휴(CPA)", placement: "관련 단지 상세 분석", model: "이용자 요청 후 성사 수수료", detail: "대출 비교, 이사·인테리어 문의를 관련 맥락에서 제안하고 제휴·광고임을 명확히 표시합니다.", state: "제휴사·전환추적 미연결", color: "border-amber-400/25 bg-amber-400/5" },
            ].map((item) => (
              <article key={item.title} className={`rounded-2xl border p-4 ${item.color}`}>
                <div className="flex items-start justify-between gap-2"><span className="text-2xl" aria-hidden="true">{item.icon}</span><span className="rounded-full bg-white/10 px-2 py-1 text-[10px] font-bold text-slate-300">{item.state}</span></div>
                <h3 className="mt-3 font-extrabold">{item.title}</h3>
                <p className="mt-1 text-xs font-bold text-cyan-200">{item.placement}</p>
                <p className="mt-2 text-xs font-bold text-slate-200">과금: {item.model}</p>
                <p className="mt-2 text-xs leading-5 text-slate-400">{item.detail}</p>
              </article>
            ))}
          </div>

          <div className="mt-7 border-t border-slate-700 pt-6">
            <h3 className="text-lg font-black">단계별 출시 순서</h3>
            <ol className="mt-4 grid gap-3 lg:grid-cols-3">
              {[
                { step: "01", title: "신뢰와 측정 기준", text: "무료 실거래·청약 탐색과 커뮤니티를 안정화하고, 출처·기준일·광고 표시를 정리합니다. CPA는 제휴 계약과 동의·추적 준비가 된 뒤 제한적으로 시험합니다." },
                { step: "02", title: "지역 파트너 파일럿", text: "정보 노출과 수요가 충분한 생활권 1~2곳(예: 강남구 대치동)과 재개발 구역 3~5곳에서 중개사·상권 파트너를 모집합니다. 문의 응답률과 실제 상담 전환을 확인해 입점료 또는 리드 과금 중 적합한 방식을 정합니다." },
                { step: "03", title: "PRO 구독과 확대", text: "반복 사용되는 심층 분석을 묶어 PRO를 출시하고, 결제·권한·환불·해지 흐름을 연결한 뒤 성과가 검증된 지역과 제휴를 확대합니다." },
              ].map((phase) => (
                <li key={phase.step} className="rounded-2xl border border-slate-700 bg-slate-900/70 p-4">
                  <p className="text-xs font-black text-cyan-300">PHASE {phase.step}</p>
                  <h4 className="mt-2 font-extrabold">{phase.title}</h4>
                  <p className="mt-2 text-xs leading-5 text-slate-400">{phase.text}</p>
                </li>
              ))}
            </ol>
          </div>

          <p className="mt-5 rounded-xl bg-slate-900 px-4 py-3 text-xs leading-5 text-slate-400">광고·제휴 노출은 일반 정보와 시각적으로 구분하고, 유료 우선 노출이 정보의 정확도나 추천 순위를 보증하는 것처럼 표현하지 않습니다. 금융 상품 정보는 제휴 기관의 최신 조건을 별도로 확인하도록 안내합니다.</p>
        </section>
      </main>

      {/* Auth Modal */}
      <UnifiedAuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        initialMode="signup"
        initialRole={selectedRole}
      />
    </div>
  );
}

export default function PricingPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#090b0e]" />}>
      <PricingContent />
    </Suspense>
  );
}
