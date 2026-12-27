"use client";

import { useState, useMemo, useEffect } from "react";
import Link from "next/link";
import { REDEVELOPMENT_DATA, RedevelopmentZone } from "@/lib/redevelopment";
import { formatBillionPriceText } from "@/lib/representativePrice";
import type { UserProfile } from "@/types/auth";
import { getStoredUser } from "@/lib/authStore";
import { claimOneTimeProTrial, canUse, hasProTrialAvailable } from "@/lib/planAccess";
import { useMembership } from "@/lib/membershipClient";
import ProPaywallModal from "@/components/ProPaywallModal";

// 설문 선택지 타입
type BudgetOption = "3억 미만" | "3~5억" | "5~7억" | "7~10억" | "10억 이상";
type ResidencyOption = "실거주 가능" | "실거주 협의 가능" | "실거주 어려움";
type PeriodOption = "3년 안쪽" | "4~7년" | "8년 이상";
type HouseCountOption = "무주택" | "1주택" | "2주택 이상" | "응답하지 않음";

export default function RedevelopmentRecommendPage() {
  // 설문 상태
  const [budget, setBudget] = useState<BudgetOption>("3~5억");
  const [residency, setResidency] = useState<ResidencyOption>("실거주 가능");
  const [period, setPeriod] = useState<PeriodOption>("4~7년");
  const [houseCount, setHouseCount] = useState<HouseCountOption>("무주택");
  // 투자 vs 실거주 비율 (기본 50:50, 0 = 100% 실거주, 100 = 100% 투자)
  const [investRatio, setInvestRatio] = useState<number>(50);

  // 약관 동의 상태
  const [agreeRequired, setAgreeRequired] = useState(false);
  const [agreeOptionalEvent, setAgreeOptionalEvent] = useState(false);
  const [agreeOptionalOverseas, setAgreeOptionalOverseas] = useState(false);

  // 결과 화면 전환 상태
  const [showResult, setShowResult] = useState(false);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [trialUnlock, setTrialUnlock] = useState(false);
  const [paywallOpen, setPaywallOpen] = useState(false);
  useMembership(); // 멤버십 확인이 끝나면 다시 그린다
  const isUnlocked = canUse("renewal_ranking", user) || trialUnlock;

  useEffect(() => {
    const syncUser = () => setUser(getStoredUser());
    syncUser();
    window.addEventListener("chajwo-auth-change", syncUser);
    window.addEventListener("storage", syncUser);
    return () => {
      window.removeEventListener("chajwo-auth-change", syncUser);
      window.removeEventListener("storage", syncUser);
    };
  }, []);

  // 추천 구역 알고리즘 매칭 (완료/일반분양 제외, 예산 엄격 매칭, 보유기간·실거주·투자비중 통합 점수)
  const { recommendedZones, budgetRange } = useMemo(() => {
    const parseInv = (z: RedevelopmentZone): number => {
      const m = String(z.minInvestmentDisplay || "").match(/[\d.]+/);
      return m ? parseFloat(m[0]) : 0;
    };

    const rangeByBudget: Record<BudgetOption, { min: number; max: number; target: number }> = {
      "3억 미만": { min: 0, max: 3.3, target: 2.5 },
      "3~5억": { min: 2.5, max: 5.5, target: 4.0 },
      "5~7억": { min: 4.5, max: 7.5, target: 6.0 },
      "7~10억": { min: 6.5, max: 10.5, target: 8.5 },
      "10억 이상": { min: 9.5, max: 99, target: 13.0 },
    };
    const range = rangeByBudget[budget];

    // 0. 이미 준공·입주·일반분양이 끝난 구역은 재개발·재건축 추천 대상에서 제외
    const activePool = REDEVELOPMENT_DATA.filter((z) => {
      const st = String(z.status || "");
      return st !== "준공" && st !== "입주" && st !== "일반분양";
    });

    // 1. 예산 엄격 필터링 (유효한 초기 투자금이 있는 구역 우선)
    const strictMatched = activePool.filter((z) => {
      const inv = parseInv(z);
      return inv > 0 && inv >= range.min && inv <= range.max;
    });

    const getPeriodScore = (status: string): number => {
      if (period === "3년 안쪽") {
        if (["관리처분인가", "이주철거", "이주/철거", "착공"].includes(status)) return 35;
        if (status === "사업시행인가") return 15;
        return 0;
      }
      if (period === "4~7년") {
        if (["사업시행인가", "건축심의", "관리처분인가"].includes(status)) return 35;
        if (status === "조합설립인가") return 20;
        return 5;
      }
      // 8년 이상
      if (["정비구역지정", "추진위원회승인", "조합설립인가", "신속통합기획", "모아타운"].includes(status)) return 35;
      if (status === "건축심의") return 15;
      return 0;
    };

    const getResidencyScore = (status: string): number => {
      const preDemo = !["이주철거", "이주/철거", "착공"].includes(status);
      if (residency === "실거주 가능") {
        return preDemo ? 20 : -15;
      }
      if (residency === "실거주 협의 가능") {
        return preDemo ? 10 : 0;
      }
      // 실거주 어려움 (갭투자/전세 승계 선호)
      return preDemo ? 10 : 5;
    };

    const scoreZone = (z: RedevelopmentZone): number => {
      const inv = parseInv(z);
      // 예산 적합도 (범위 중앙값에 가까울수록 고득점, 범위 밖이면 거리만큼 큰 감점)
      const inRange = inv > 0 && inv >= range.min && inv <= range.max;
      const budgetScore = inRange
        ? 40 - Math.min(20, Math.abs(inv - range.target) * 6)
        : -Math.abs(inv - range.target) * 12;

      const periodScore = getPeriodScore(z.status);
      const residencyScore = getResidencyScore(z.status);

      const investWeight = investRatio / 100;
      const liveWeight = 1 - investWeight;

      // 투자 점수: 일반분양 비율 + 초기 단계 잠재력
      const investScore = Math.min(40, (z.generalRatio || 25) * 1.1);
      // 실거주 점수: 대단지(최대 3,500세대 상한으로 특정 초거대 단지 독식 방지) + 역세권 도보시간
      const unitScore = Math.min(22, (z.totalUnits || 800) / 150);
      const walkScore = Math.max(0, 18 - Math.min(z.walkMinutes || 10, 15) * 1.2);
      const liveScore = unitScore + walkScore;

      // 다주택자 규제가 상대적으로 덜한 초기·수도권 구역 소폭 가산
      const houseAdj =
        houseCount === "2주택 이상" && ["관리처분인가", "이주철거", "이주/철거", "착공"].includes(z.status)
          ? -10
          : 0;

      return (
        budgetScore +
        periodScore +
        residencyScore +
        houseAdj +
        investScore * investWeight +
        liveScore * liveWeight
      );
    };

    const candidatePool = strictMatched.length >= 5 ? strictMatched : activePool;
    const sorted = [...candidatePool].sort((a, b) => scoreZone(b) - scoreZone(a));

    const results: RedevelopmentZone[] = [];
    const usedIds = new Set<string>();
    for (const z of sorted) {
      if (!usedIds.has(z.id)) {
        usedIds.add(z.id);
        results.push(z);
        if (results.length >= 5) break;
      }
    }

    return { recommendedZones: results, budgetRange: range };
  }, [budget, residency, period, houseCount, investRatio]);

  // 상위 1순위 공개 구역
  const topZone = recommendedZones[0];
  // 2~5순위는 PRO 전용 추천 구역
  const subZones = recommendedZones.slice(1, 5);

  // 투자/실거주 라벨
  const investRatioLabel = `실거주 ${100 - investRatio}% · 투자 ${investRatio}%`;

  return (
    <div className="min-h-screen bg-slate-50 font-sans text-slate-900 pb-20">
      <ProPaywallModal
        open={paywallOpen}
        feature="맞춤 추천 2~5순위와 구역 비교"
        trialAvailable={hasProTrialAvailable()}
        onTry={() => {
          if (claimOneTimeProTrial()) {
            setTrialUnlock(true);
            setPaywallOpen(false);
          }
        }}
        onClose={() => setPaywallOpen(false)}
      />
      {/* 1. 상단 글로벌 네비게이션 바 */}
      <header className="h-14 md:h-16 bg-white border-b border-slate-200 px-4 md:px-8 flex items-center justify-between sticky top-0 z-30 shadow-xs">
        <div className="flex items-center gap-6">
          <Link href="/" className="flex items-center gap-2 group">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-blue-600 to-blue-700 flex items-center justify-center shadow-md">
              <span className="text-white text-base font-black">F</span>
            </div>
            <span className="text-lg font-black tracking-tight text-slate-900">찾아줘</span>
          </Link>

          <nav className="hidden md:flex items-center gap-2 text-sm font-bold text-slate-600">
            <Link href="/redevelopment" className="px-3 py-1.5 rounded-lg hover:bg-slate-100 transition-colors">
              🔨 재개발 지도
            </Link>
            <Link
              href="/redevelopment/recommend"
              className="px-3 py-1.5 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 flex items-center gap-1.5"
            >
              <span>🎯 맞춤 구역추천</span>
              <span className="text-[10px] bg-blue-600 text-white font-extrabold px-1.5 py-0.2 rounded-full">
                AI
              </span>
            </Link>
            <Link href="/subscriptions" className="px-3 py-1.5 rounded-lg hover:bg-slate-100 transition-colors">
              🏗️ 분양정보
            </Link>
            <Link href="/search" className="px-3 py-1.5 rounded-lg hover:bg-slate-100 transition-colors">
              🏢 아파트 찾기
            </Link>
          </nav>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/redevelopment"
            className="text-xs font-bold text-blue-600 hover:text-blue-700 flex items-center gap-1 bg-blue-50 px-3 py-1.5 rounded-xl border border-blue-200"
          >
            <span>🗺️ 지도에서 구역 찾기</span>
          </Link>
        </div>
      </header>

      {/* 2. 메인 컨텐츠 영역 */}
      <main className="max-w-3xl mx-auto px-4 py-8">
        {!showResult ? (
          /* ==================== 1단계: 조건 입력 폼 ==================== */
          <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 sm:p-10 space-y-9">
            {/* 상단 안내 */}
            <div className="border-b border-slate-100 pb-6">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 text-blue-700 text-xs font-extrabold mb-3">
                <span>🎯</span>
                <span>내 조건에 맞춘 정비구역 분석</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
                내 조건에 딱 맞는 재개발 구역 추천
              </h1>
              <p className="text-slate-500 text-xs sm:text-sm font-medium mt-1.5 leading-relaxed">
                자금, 실거주 여부, 보유 기간, 투자 비중을 종합 분석하여 최적의 사업 구역을 1:1로 매칭해 드립니다.
              </p>
            </div>

            {/* 문항 01: 매입 예산 */}
            <div className="space-y-3">
              <div className="flex items-start gap-2">
                <span className="text-blue-600 font-black text-base sm:text-lg">01</span>
                <div>
                  <h3 className="font-extrabold text-slate-900 text-base sm:text-lg">
                    대출을 포함해 얼마까지 매입할 계획인가요?
                  </h3>
                  <p className="text-slate-500 text-xs font-normal mt-0.5">
                    예: 내 돈 3억 + 확인한 대출 2억 = 5억. 취득세와 추가분담금은 따로 준비해야 해요.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-1">
                {(["3억 미만", "3~5억", "5~7억", "7~10억", "10억 이상"] as BudgetOption[]).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setBudget(opt)}
                    className={`py-3 px-2 rounded-xl text-xs sm:text-sm font-bold border transition-all text-center ${
                      budget === opt
                        ? "border-blue-600 bg-blue-50/70 text-blue-700 shadow-xs ring-1 ring-blue-600"
                        : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                    }`}
                  >
                    {formatBillionPriceText(opt)}
                  </button>
                ))}
              </div>
            </div>

            {/* 문항 02: 직접 거주 가능 여부 */}
            <div className="space-y-3">
              <div className="flex items-start gap-2">
                <span className="text-blue-600 font-black text-base sm:text-lg">02</span>
                <div>
                  <h3 className="font-extrabold text-slate-900 text-base sm:text-lg">
                    매입한 집에 직접 거주할 수 있나요?
                  </h3>
                  <p className="text-slate-500 text-xs font-normal mt-0.5">
                    내 생활 조건을 묻는 질문이에요. 선택만으로 법적 실거주 요건이 충족되지는 않아요.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 pt-1">
                {(["실거주 가능", "실거주 협의 가능", "실거주 어려움"] as ResidencyOption[]).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setResidency(opt)}
                    className={`py-3 px-2 rounded-xl text-xs sm:text-sm font-bold border transition-all text-center ${
                      residency === opt
                        ? "border-blue-600 bg-blue-50/70 text-blue-700 shadow-xs ring-1 ring-blue-600"
                        : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                    }`}
                  >
                    {/* 좁은 화면에서는 "실거주 / 협의 가능"처럼 의미 단위로만 줄을 바꾼다 */}
                    <span className="inline-block">{opt.split(" ")[0]}</span>{" "}
                    <span className="inline-block">{opt.split(" ").slice(1).join(" ")}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* 문항 03: 자금 묶어둘 기간 */}
            <div className="space-y-3">
              <div className="flex items-start gap-2">
                <span className="text-blue-600 font-black text-base sm:text-lg">03</span>
                <div>
                  <h3 className="font-extrabold text-slate-900 text-base sm:text-lg">
                    자금을 몇 년 정도 묶어둘 수 있나요?
                  </h3>
                  <p className="text-slate-500 text-xs font-normal mt-0.5">
                    내가 기다릴 수 있는 기간이에요. 이 기간 안에 입주할 수 있다는 뜻은 아니에요.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 pt-1">
                {(["3년 안쪽", "4~7년", "8년 이상"] as PeriodOption[]).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setPeriod(opt)}
                    className={`py-3 px-2 rounded-xl text-xs sm:text-sm font-bold border transition-all text-center ${
                      period === opt
                        ? "border-blue-600 bg-blue-50/70 text-blue-700 shadow-xs ring-1 ring-blue-600"
                        : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>

            {/* 문항 04: 보유 주택 수 */}
            <div className="space-y-3">
              <div className="flex items-start gap-2">
                <span className="text-blue-600 font-black text-base sm:text-lg">04</span>
                <div>
                  <h3 className="font-extrabold text-slate-900 text-base sm:text-lg">
                    현재 보유한 주택이 있나요?
                  </h3>
                  <p className="text-slate-500 text-xs font-normal mt-0.5">
                    순위가 아니라, 이후 세금·대출 확인사항에 참고해요.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                {(["무주택", "1주택", "2주택 이상", "응답하지 않음"] as HouseCountOption[]).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setHouseCount(opt)}
                    className={`py-3 px-2 rounded-xl text-xs sm:text-sm font-bold border transition-all text-center ${
                      houseCount === opt
                        ? "border-blue-600 bg-blue-50/70 text-blue-700 shadow-xs ring-1 ring-blue-600"
                        : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>

            {/* ⭐ 문항 05 (사용자 요청 추가): 투자 vs 실거주 비율 */}
            <div className="space-y-4 pt-2 border-t border-slate-100">
              <div className="flex items-start gap-2">
                <span className="text-blue-600 font-black text-base sm:text-lg">05</span>
                <div className="w-full">
                  <div className="flex items-center justify-between">
                    <h3 className="font-extrabold text-slate-900 text-base sm:text-lg">
                      투자 목적과 실거주 목적의 비중은 어떻게 되나요?
                    </h3>
                  </div>
                  <p className="text-slate-500 text-xs font-normal mt-0.5">
                    시세차익 중심의 갭투자형 구역과 쾌적한 주거만족도 중심의 입주형 구역을 차등 추천합니다.
                  </p>
                </div>
              </div>

              {/* 비율 슬라이더 및 프리셋 */}
              <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200/80 space-y-4">
                <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1 text-center text-xs font-extrabold">
                  <span className="inline-flex items-center justify-center gap-1 whitespace-nowrap text-emerald-700"><span aria-hidden>🏡</span>실거주</span>
                  <span className="rounded-lg border border-slate-200 bg-white px-2 py-1 font-black tabular-nums text-blue-700 shadow-2xs sm:text-sm">
                    {100 - investRatio}% : {investRatio}%
                  </span>
                  <span className="inline-flex items-center justify-center gap-1 whitespace-nowrap text-blue-700"><span aria-hidden>📈</span>투자</span>
                </div>

                {/* 인터랙티브 슬라이더 */}
                <input
                  type="range"
                  aria-label="투자 비중"
                  aria-valuetext={investRatioLabel}
                  min="0"
                  max="100"
                  step="10"
                  value={investRatio}
                  onChange={(e) => setInvestRatio(parseInt(e.target.value, 10))}
                  className="w-full h-2.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
                />

                {/* 5대 빠른 프리셋 선택 버튼 */}
                <div className="grid grid-cols-5 gap-1.5 text-center">
                  {[
                    { label: "실거주 100", val: 0 },
                    { label: "실거주 70", val: 30 },
                    { label: "반반 50:50", val: 50 },
                    { label: "투자 70", val: 70 },
                    { label: "순수투자 100", val: 100 },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => setInvestRatio(preset.val)}
                      className={`py-1.5 px-1 rounded-lg text-[11px] font-bold border transition-colors ${
                        investRatio === preset.val
                          ? "bg-slate-900 text-white border-slate-900 shadow-2xs"
                          : "bg-white text-slate-600 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* 약관 및 동의 체크박스 (이미지 2 동일) */}
            <div className="space-y-4 pt-4 border-t border-slate-100">
              {/* 필수 동의 */}
              <label className="flex items-start gap-3 cursor-pointer group">
                <input
                  type="checkbox"
                  checked={agreeRequired}
                  onChange={(e) => setAgreeRequired(e.target.checked)}
                  className="mt-1 w-4 h-4 text-blue-600 rounded border-slate-300 focus:ring-blue-500 cursor-pointer"
                />
                <span className="text-xs text-slate-700 leading-relaxed font-medium">
                  <span className="text-blue-600 font-bold">[필수]</span> 조건별 미리보기 생성·보관을 위해 예산·거주
                  가능 여부·보유 기간·주택 보유 구간, 임의 브라우저 식별값과 동의 기록을 생성 후 30일간 처리하는 데
                  동의합니다. 동의를 거부할 수 있으나 목록을 생성할 수 없습니다.{" "}
                  <span className="underline text-slate-500 hover:text-slate-800 cursor-pointer">개인정보 안내</span>
                </span>
              </label>

              {/* 선택 광고 성과 측정 안내 박스 */}
              <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200/80 space-y-3">
                <div>
                  <h4 className="text-xs font-bold text-slate-800">광고 성과 측정은 선택입니다.</h4>
                  <p className="text-[11px] text-slate-500 leading-relaxed mt-0.5">
                    동의하면 분석 광고를 보고 추천 결과를 확인했는지 측정합니다. 동의하지 않아도 무료 추천을 볼 수
                    있습니다.{" "}
                    <span className="underline text-slate-600 hover:text-slate-900 cursor-pointer">제공 정보 확인</span>
                  </p>
                </div>

                <div className="space-y-2 pt-1 border-t border-slate-200/60">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={agreeOptionalEvent}
                      onChange={(e) => setAgreeOptionalEvent(e.target.checked)}
                      className="w-3.5 h-3.5 text-blue-600 rounded border-slate-300 focus:ring-blue-500 cursor-pointer"
                    />
                    <span className="text-xs text-slate-600 font-medium">
                      [선택] 결과 확인 이벤트와 방문 정보를 제공하는 데 동의합니다.
                    </span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={agreeOptionalOverseas}
                      onChange={(e) => setAgreeOptionalOverseas(e.target.checked)}
                      className="w-3.5 h-3.5 text-blue-600 rounded border-slate-300 focus:ring-blue-500 cursor-pointer"
                    />
                    <span className="text-xs text-slate-600 font-medium">
                      [선택] 위 정보의 국외(미국) 이전에 동의합니다.
                    </span>
                  </label>
                </div>
              </div>
            </div>

            {/* 추천 구역 확인하기 버튼 */}
            <div className="pt-2">
              <button
                type="button"
                disabled={!agreeRequired}
                onClick={() => {
                  window.scrollTo({ top: 0, behavior: "smooth" });
                  setShowResult(true);
                }}
                className={`w-full py-4 rounded-2xl font-black text-base shadow-lg transition-all ${
                  agreeRequired
                    ? "bg-slate-900 hover:bg-slate-800 text-white shadow-slate-900/20 active:scale-[0.99] cursor-pointer"
                    : "bg-slate-300 text-slate-500 cursor-not-allowed"
                }`}
              >
                추천 구역 확인하기
              </button>
            </div>
          </div>
        ) : (
          /* ==================== 2단계: 추천 결과 화면 (이미지 3 동일) ==================== */
          <div className="space-y-6 animate-fadeIn">
            {/* 상단 헤더 & 조건 변경 버튼 */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
                  내게 맞는 추천 재개발 구역 목록
                </h1>
                <p className="text-slate-500 text-xs sm:text-sm font-medium mt-1">
                  입력한 조건과 현재 확인 가능한 자료를 기준으로, 먼저 살펴볼 구역을 순서대로 정리했습니다.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setShowResult(false)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 shadow-xs shrink-0 self-start sm:self-auto"
              >
                <span>✨</span>
                <span>조건 변경하기</span>
              </button>
            </div>

            {/* 조건 요약 바 */}
            <div className="bg-white rounded-2xl border border-slate-200/90 p-3.5 flex flex-wrap items-center gap-2 text-xs font-bold shadow-2xs">
              <span className="text-slate-400 font-medium">적용 조건:</span>
              <span className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 border border-blue-200">
                예산 {budget}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200">
                {residency}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-purple-50 text-purple-700 border border-purple-200">
                보유기간 {period}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200">
                {houseCount}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-slate-900 text-white font-black">
                {investRatioLabel}
              </span>
            </div>

            {/* 메인 결과 카드 (이미지 3의 다크 헤더 카드 형태) */}
            <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-lg">
              {/* 다크 배너 헤더 */}
              <div className="bg-slate-900 text-white p-5 sm:p-6 flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-bold text-slate-400 tracking-wider">추천 구역 목록</span>
                  <h3 className="text-lg sm:text-xl font-black tracking-tight mt-0.5">내 조건에 맞춘 투자구역</h3>
                </div>
                <span className="px-3 py-1 rounded-full bg-slate-800 text-blue-400 text-xs font-extrabold border border-slate-700">
                  {isUnlocked ? "3곳 전체 공개됨" : "1곳 우선 공개"}
                </span>
              </div>

              {/* 01 가장 먼저 살펴볼 추천 구역 (무료 오픈) */}
              {topZone && (
                <div className="p-6 sm:p-8 border-b border-slate-100 bg-blue-50/20">
                  <div className="flex items-start gap-4">
                    <span className="text-blue-600 font-black text-xl sm:text-2xl mt-0.5 shrink-0">01</span>
                    <div className="space-y-3 w-full">
                      <div>
                        <span className="text-[11px] font-extrabold text-blue-600 tracking-wide">
                          가장 먼저 살펴볼 추천 구역
                        </span>
                        <div className="flex flex-wrap items-baseline gap-2 mt-0.5">
                          <h2 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
                            {topZone.name}
                          </h2>
                          <span className="text-xs text-slate-500 font-bold">
                            📍 {topZone.district} · {topZone.type} ({topZone.status})
                          </span>
                        </div>
                      </div>

                      {/* 핵심 지표 칩 그리드 */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2">
                        <div className="bg-white p-3 rounded-2xl border border-slate-200/90 shadow-2xs">
                          <span className="text-[10px] text-slate-400 font-bold">초기 투자금</span>
                          <div className="text-sm sm:text-base font-black text-blue-600">
                            {formatBillionPriceText(topZone.minInvestmentDisplay || "3.5억~")}
                          </div>
                        </div>
                        <div className="bg-white p-3 rounded-2xl border border-slate-200/90 shadow-2xs">
                          <span className="text-[10px] text-slate-400 font-bold">예정 세대수</span>
                          <div className="text-sm sm:text-base font-black text-slate-900">
                            {topZone.totalUnits.toLocaleString()}세대
                          </div>
                        </div>
                        <div className="bg-white p-3 rounded-2xl border border-slate-200/90 shadow-2xs">
                          <span className="text-[10px] text-slate-400 font-bold">진행 단계</span>
                          <div className="text-sm sm:text-base font-black text-slate-900">{topZone.status}</div>
                        </div>
                        <div className="bg-white p-3 rounded-2xl border border-slate-200/90 shadow-2xs">
                          <span className="text-[10px] text-slate-400 font-bold">시공사</span>
                          <div className="text-xs sm:text-sm font-black text-slate-800 truncate">
                            {topZone.builder || "미정"}
                          </div>
                        </div>
                      </div>

                      {/* AI 맞춤 추천 분석 사유 */}
                      <div className="bg-white rounded-2xl p-4 border border-blue-100 shadow-2xs space-y-2">
                        <div className="flex items-center gap-1.5 text-xs font-black text-blue-700">
                          <span>💡</span>
                          <span>내 조건과 일치하는 이유</span>
                        </div>
                        <ul className="text-xs text-slate-600 space-y-1 font-medium list-disc list-inside">
                          <li>
                            {(() => {
                              const inv = parseFloat(String(topZone.minInvestmentDisplay || "").match(/[\d.]+/)?.[0] || "0");
                              const fits = inv > 0 && inv >= budgetRange.min && inv <= budgetRange.max;
                              if (fits) {
                                return investRatio <= 30 ? (
                                  <>
                                    입력하신 예산(<strong className="text-slate-900">{budget}</strong>) 범위 내 초기 자금(
                                    <strong className="text-slate-900">{formatBillionPriceText(topZone.minInvestmentDisplay)}</strong>)으로
                                    실거주 겸 조합원 입주권 확보가 가능한 구역입니다.
                                  </>
                                ) : (
                                  <>
                                    입력하신 예산(<strong className="text-slate-900">{budget}</strong>)에 부합하는 초기 투자금(
                                    <strong className="text-slate-900">{formatBillionPriceText(topZone.minInvestmentDisplay)}</strong>) 수준입니다.
                                  </>
                                );
                              }
                              return (
                                <>
                                  입력하신 예산(<strong className="text-slate-900">{budget}</strong>)과 가장 근접한 대안 구역(초기{" "}
                                  <strong className="text-slate-900">{formatBillionPriceText(topZone.minInvestmentDisplay)}</strong>)입니다.
                                </>
                              );
                            })()}
                          </li>
                          <li>
                            현재 진행 단계(<strong className="text-slate-900">{topZone.status}</strong>) 기준, 예상 보유
                            기간(<strong className="text-slate-900">{period}</strong>)과 {residency} 조건에 적합합니다.
                          </li>
                          <li>
                            {investRatio <= 30 ? (
                              <>
                                <strong className="text-slate-900">{topZone.totalUnits.toLocaleString()}세대</strong> 규모와{" "}
                                <strong className="text-slate-900">{topZone.nearestStation || "역세권 인프라"}</strong>를 갖춘 실거주 우선 추천 구역입니다.
                              </>
                            ) : (
                              <>
                                {topZone.generalRatio ? <>일반분양 비율 <strong className="text-slate-900">{topZone.generalRatio}%</strong>와{" "}</> : null}
                                {houseCount} 조건을 반영해 사업성·추진 속도를 균형 있게 선정했습니다.
                              </>
                            )}
                          </li>
                        </ul>
                      </div>

                      {/* 지도 및 상세 링크 */}
                      <div className="pt-1">
                        <Link
                          href={`/redevelopment?zone=${topZone.id}`}
                          className="inline-flex items-center gap-1 text-xs font-bold text-blue-600 hover:text-blue-700 hover:underline"
                        >
                          <span>🗺️ 지도에서 이 구역 경계선 및 실거래가 확인하기 →</span>
                        </Link>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* 🔒 나머지 구역 블러/잠금 안내 영역 (이미지 3 동일) */}
              {!isUnlocked ? (
                <div className="p-6 bg-slate-50 border-b border-slate-200/80">
                  <div className="bg-blue-50/80 rounded-2xl p-4 border border-blue-200 flex items-start gap-3">
                    <span className="text-blue-600 text-lg mt-0.5">🔒</span>
                    <div>
                      <h4 className="text-sm font-black text-blue-950">
                        나머지 추천 구역과 추천 이유는 전체 목록에서 제공합니다.
                      </h4>
                      <p className="text-xs text-blue-800/80 font-medium mt-0.5 leading-relaxed">
                        추천 구역 2~5순위의 이름과 조건별 추천 이유, 비교표와 다음 확인사항이
                        포함됩니다.
                      </p>
                    </div>
                  </div>
                </div>
              ) : null}

              {subZones.map((zone, index) => (
                <div
                  key={zone.id}
                  className={`p-6 flex items-center justify-between ${index < subZones.length - 1 ? "border-b border-slate-100" : ""}`}
                >
                  <div className="flex items-center gap-4">
                    <span className="text-slate-300 font-black text-lg">{String(index + 2).padStart(2, "0")}</span>
                    <div>
                      {isUnlocked ? (
                        <div>
                          <div className="text-base font-black text-slate-900">{zone.name}</div>
                          <div className="text-xs text-slate-500 font-medium">
                            {zone.district} · {zone.status} · 초기 {formatBillionPriceText(zone.minInvestmentDisplay)}
                          </div>
                        </div>
                      ) : (
                        <div className="text-sm font-bold text-slate-500">추천 구역 {index + 2}</div>
                      )}
                    </div>
                  </div>
                  {!isUnlocked ? (
                    <span className="text-xs font-bold text-slate-400 flex items-center gap-1">
                      <span>🔒</span><span>PRO에서 공개</span>
                    </span>
                  ) : (
                    <Link href={`/redevelopment?zone=${zone.id}`} className="text-xs font-bold text-blue-600 hover:underline">
                      상세보기 →
                    </Link>
                  )}
                </div>
              ))}
            </div>

            {/* 하단 결제/액션 바 (이미지 3 하단 동일) */}
            {recommendedZones.length > 0 && (
              <div className="bg-indigo-50 rounded-3xl border border-indigo-200 p-5 sm:p-6 flex flex-col sm:flex-row items-center justify-between gap-4">
                <div>
                  <h4 className="text-base font-black text-indigo-950">추천 구역 임장 브리핑 <span className="ml-1 rounded bg-indigo-600 px-1.5 py-0.5 text-[10px] text-white align-middle">PRO</span></h4>
                  <p className="text-xs text-indigo-900/70 font-medium mt-0.5">상위 추천 구역을 가까운 순서로 잇는 동선, 구역 비교표, 현장 체크리스트를 한 장으로 만듭니다.</p>
                </div>
                <Link href={`/redevelopment/briefing?ids=${recommendedZones.slice(0, 5).map((z) => z.id).join(",")}`} className="w-full sm:w-auto px-6 py-3.5 bg-indigo-600 hover:bg-indigo-700 text-white font-black text-sm rounded-2xl shrink-0 text-center">
                  임장 브리핑 만들기 →
                </Link>
              </div>
            )}

            {!isUnlocked ? (
              <div className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-sm">
                <div>
                  <h4 className="text-base font-black text-slate-900">나머지 추천구역과 투자전략 확인하기</h4>
                  <p className="text-xs text-slate-500 font-medium mt-0.5">
                    추천 2~5순위와 구역별 분석, 비교 정보를 확인할 수 있습니다.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setPaywallOpen(true)}
                  className="w-full sm:w-auto px-6 py-3.5 bg-indigo-600 hover:bg-indigo-700 text-white font-black text-sm rounded-2xl shrink-0 text-center"
                >
                  PRO로 전체 추천 확인 →
                </button>
              </div>
            ) : null}
          </div>
        )}
      </main>

    </div>
  );
}

