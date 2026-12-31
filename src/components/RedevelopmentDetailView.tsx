"use client";

import { projectPath } from "@/lib/renewalUrl";
import RenewalMarket from "./RenewalMarket";
import { useState, useRef, useEffect, useMemo } from "react";
import { RedevelopmentZone, RedevelopmentTransaction } from "@/lib/redevelopment";
import RedevelopmentInvestmentCalculator from "@/components/RedevelopmentInvestmentCalculator";
import RedevelopmentPriceTrendChart from "@/components/RedevelopmentPriceTrendChart";
import AuthModal from "@/components/AuthModal";
import RedevelopmentFooter from "@/components/RedevelopmentFooter";
import RedevelopmentCommunitySection from "@/components/RedevelopmentCommunitySection";
import { getStoredUser } from "@/lib/authStore";
import type { RealTradeRecord } from "@/lib/publicRedevelopmentApi";
import { eokShort, eokText, marketScope } from "@/lib/zoneMarketText";
import { PYEONG_M2, landPricePerPyeong } from "@/lib/zoneTrades";
import RenewalCompareTable from "@/components/RenewalCompareTable";
import ZoneSurroundings from "@/components/ZoneSurroundings";

interface RedevelopmentDetailViewProps {
  zone: RedevelopmentZone;
  onClose: () => void;
}

const SECTIONS = [
  { id: "section-trades", label: "실거래" },
  { id: "section-progress", label: "진행현황" },
  { id: "section-surroundings", label: "입지·인근비교" },
  { id: "section-calculator", label: "분담금 계산" },
  { id: "section-notices", label: "고시·공고" },
  { id: "section-faq", label: "FAQ" },
  { id: "section-community", label: "구역토론" },
  { id: "section-source", label: "데이터출처" },
];

export default function RedevelopmentDetailView({
  zone,
  onClose,
}: RedevelopmentDetailViewProps) {
  const [activeSection, setActiveSection] = useState<string>("section-trades");
  // 통합 원장에서 만든 구역: 세대수·시공사·분담금 같은 사업성 지표가 없다.
  const registry = zone.registry;
  const projectId = registry?.uid || zone.permanentProjectId;
  const stageText = registry?.closed ? registry.stageLabel : registry?.displayStage || zone.status;
  const stageDateText = zone.statusDate && zone.statusDate !== "-" ? zone.statusDate : "";
  const sections = useMemo(
    () => (registry ? SECTIONS.filter((sec) => sec.id !== "section-calculator") : SECTIONS),
    [registry]
  );
  const [jibunFilter, setJibunFilter] = useState("");
  const [noticeTypeFilter, setNoticeTypeFilter] = useState<string>("전체");
  const [expandedFaqIndex, setExpandedFaqIndex] = useState<number | null>(0);
  const [copiedAddress, setCopiedAddress] = useState(false);

  // 로그인 & 더보기 상태
  const [user, setUser] = useState<{ name: string } | null>(() => getStoredUser());
  const isLoggedIn = Boolean(user);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [showAllTransactions, setShowAllTransactions] = useState(false);

  const scrollContainerRef = useRef<HTMLDivElement>(null);

  // 섹션 스크롤 스파이 (Scrollspy)
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;

    const handleScroll = () => {
      const containerRect = container.getBoundingClientRect();
      const checkY = containerRect.top + 80; // 스티키 탭바 바로 아래 기준선

      for (let i = sections.length - 1; i >= 0; i--) {
        const sec = container.querySelector<HTMLElement>(`#${sections[i].id}`);
        if (sec) {
          const secRect = sec.getBoundingClientRect();
          if (secRect.top <= checkY) {
            setActiveSection(sections[i].id);
            break;
          }
        }
      }
    };

    container.addEventListener("scroll", handleScroll, { passive: true });
    return () => container.removeEventListener("scroll", handleScroll);
  }, [sections]);

  // 탭 클릭 시 해당 섹션으로 부드러운 스크롤 이동
  const scrollToSection = (sectionId: string) => {
    setActiveSection(sectionId);
    const container = scrollContainerRef.current;
    if (!container) return;

    // document.getElementById 대신 container 내부에서 검색 (모바일/데스크탑 뷰 동시 마운트 대응)
    const target = container.querySelector<HTMLElement>(`#${sectionId}`);
    if (!target) return;

    const containerRect = container.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    const stickyTabsHeight = 46; // 상단 스티키 탭 네비게이션 높이 보정

    // 현재 스크롤 위치 + 타겟 섹션의 뷰포트 상대 위치 - 스티키 탭 높이
    const targetScrollTop =
      container.scrollTop + (targetRect.top - containerRect.top) - stickyTabsHeight;

    container.scrollTo({
      top: Math.max(0, targetScrollTop),
      behavior: "smooth",
    });
  };

  // 주소 복사
  const handleCopyAddress = () => {
    if (navigator?.clipboard) {
      navigator.clipboard.writeText(zone.address);
      setCopiedAddress(true);
      setTimeout(() => setCopiedAddress(false), 2000);
    }
  };

  // 간편 회원가입 / 로그인 성공 처리
  const handleAuthSuccess = (userData: { name: string; email: string; provider: string }) => {
    setUser(userData);
    setShowAllTransactions(true);
  };

  // 국토교통부 실시간 API 연동 상태
  const [liveTrades, setLiveTrades] = useState<(RealTradeRecord & { isZoneJibun?: boolean })[]>([]);
  const [liveDong, setLiveDong] = useState<string>("");
  const [isLiveLoading, setIsLiveLoading] = useState(false);
  const [liveApiActive, setLiveApiActive] = useState(false);

  // 구역 변경 시 국토교통부 실시간 실거래가 API 다이렉트 연동 (구역 법정동 단위 정밀 조회)
  useEffect(() => {
    let ignore = false;
    async function loadLiveTrades() {
      setLiveTrades([]);
      setLiveDong("");
      setLiveApiActive(false);
      setIsLiveLoading(true);
      try {
        const query = registry
          ? `address=${encodeURIComponent(zone.address)}&zoneName=${encodeURIComponent(zone.name)}`
          : `zoneId=${encodeURIComponent(zone.id)}`;
        const res = await fetch(`/api/redevelopment/real-trade?${query}&months=12`);
        if (res.ok) {
          const data = await res.json();
          if (!ignore && data.trades && data.trades.length > 0) {
            setLiveTrades(data.trades);
            if (data.dong) setLiveDong(data.dong);
            setLiveApiActive(true);
          }
        }
      } catch (err) {
        console.error("국토교통부 API 연동 오류:", err);
      } finally {
        if (!ignore) setIsLiveLoading(false);
      }
    }
    loadLiveTrades();
    return () => { ignore = true; };
  }, [zone.id, zone.address, registry]);

  // 국토교통부 신고 거래만 쓴다. 대지면적이 신고되지 않은 거래(아파트 등)의 대지지분은 어림하지 않고 비워 둔다.
  const allMergedTransactions = useMemo(() => liveTrades.map((t, idx): RedevelopmentTransaction => ({
    id: `live-molit-${idx}`,
    date: t.date,
    type: t.houseType,
    builtYear: t.builtYear,
    addressDetail: t.addressDetail,
    floor: t.floor,
    tradePriceManwon: t.tradePriceManwon,
    landPyeong: t.landAreaM2 ? Number((t.landAreaM2 / PYEONG_M2).toFixed(1)) : 0,
    exclusivePyeong: Number((t.exclusiveAreaM2 / PYEONG_M2).toFixed(1)),
    landPricePerPyeongManwon: landPricePerPyeong(t) ?? 0,
    isZoneJibun: t.isZoneJibun,
  })).sort((a, b) => b.date.localeCompare(a.date)), [liveTrades]);
  const isAptZone = allMergedTransactions.some((t) => t.type === "아파트");

  // 국토부 실거래 데이터 기반 연식별 대지지분 평당가 실시간 산출
  const livePriceByAge = useMemo(() => {
    const currentYear = new Date().getFullYear();
    const villaTrades = allMergedTransactions.filter((t) => t.type === "다세대" || t.type === "연립");
    const singleTrades = allMergedTransactions.filter((t) => t.type === "단독" || t.type === "다가구");

    const under10 = villaTrades.filter((t) => t.builtYear >= currentYear - 10 && t.landPricePerPyeongManwon > 0);
    const midAge = villaTrades.filter(
      (t) => t.builtYear >= currentYear - 30 && t.builtYear < currentYear - 10 && t.landPricePerPyeongManwon > 0
    );
    const over30 = villaTrades.filter((t) => t.builtYear < currentYear - 30 && t.builtYear > 0 && t.landPricePerPyeongManwon > 0);
    const singleValid = singleTrades.filter((t) => t.landPricePerPyeongManwon > 0);

    const calcAvg = (arr: RedevelopmentTransaction[]) =>
      arr.length > 0 ? Math.round(arr.reduce((sum, t) => sum + t.landPricePerPyeongManwon, 0) / arr.length) : 0;

    return {
      villaUnder10Year: calcAvg(under10),
      villa11To30Year: calcAvg(midAge),
      villaOver30Year: calcAvg(over30),
      singleHouse: calcAvg(singleValid),
    };
  }, [allMergedTransactions]);

  // 실거래 필터
  const filteredTransactions = allMergedTransactions.filter((tx) =>
    jibunFilter
      ? tx.addressDetail.includes(jibunFilter) ||
        tx.type.includes(jibunFilter) ||
        tx.date.includes(jibunFilter)
      : true
  );

  // 고시공고 필터
  const filteredNotices = zone.notices.filter((n) =>
    noticeTypeFilter === "전체" ? true : n.type === noticeTypeFilter
  );

  return (
    <div className="flex flex-col h-full bg-white border-l border-slate-200 overflow-hidden shadow-2xl">
      {/* ======================================================== */}
      {/* 1. 상단 슬림 고정 헤더: 뱃지 + 구역 이름 + 닫기 버튼 */}
      {/* ======================================================== */}
      <div className="px-4 py-3 sm:px-5 sm:py-3.5 border-b border-slate-100 bg-white sticky top-0 z-30 shadow-2xs shrink-0">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none whitespace-nowrap mb-1">
              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-50 text-blue-700 border border-blue-200 shrink-0 whitespace-nowrap">
                {registry?.typeLabel || zone.type}
              </span>
              <span className="px-2 py-0.5 rounded-full text-xs text-slate-600 bg-slate-100 font-medium shrink-0 whitespace-nowrap">
                {zone.region} {zone.district}
              </span>
            </div>
            <h2 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight truncate">
              {zone.name}
            </h2>
            {projectId && <a className="text-xs font-semibold text-blue-700" href={projectPath(projectId)}>사업 상세·고시 원문 보기 →</a>}
          </div>
          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full transition-colors shrink-0 cursor-pointer"
            title="닫기"
          >
            <svg
              className="w-5 h-5"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </button>
        </div>
      </div>

      {/* ======================================================== */}
      {/* 2. 롱 스크롤 본문 컨테이너: 정보 확인 영역 극대화 (화면의 80% 이상) */}
      {/* ======================================================== */}
      <div
        ref={scrollContainerRef}
        className="flex-1 overflow-y-auto scroll-smooth"
      >
        {/* 구역 메타 요약 정보 (스크롤 시 자연스럽게 위로 올라감) */}
        <div className="p-3.5 sm:p-5 bg-white border-b border-slate-100 space-y-2.5">
          {/* 🌟 명확하게 잘 보이는 대표 소재지 주소 바 */}
          <div className="flex items-center justify-between text-xs py-2 px-3 bg-slate-100/80 hover:bg-slate-100 rounded-xl text-slate-800 font-medium border border-slate-200/80 transition-colors">
            <div className="flex items-center gap-1.5 truncate">
              <span className="text-base leading-none">📍</span>
              <span className="text-slate-500 font-normal shrink-0">소재지:</span>
              <span className="font-bold text-slate-900 truncate">
                {zone.address}
              </span>
            </div>
            <button
              onClick={handleCopyAddress}
              className="ml-2 px-2 py-0.5 rounded-md bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-600 border border-slate-200 shadow-2xs shrink-0 transition-colors cursor-pointer"
              title="주소 복사"
            >
              {copiedAddress ? "복사완료 ✓" : "복사"}
            </button>
          </div>

          {/* 핵심 메타 라인: 단계, 세대수, 시공사 */}
          <div className="flex flex-wrap items-center gap-2 text-xs py-2 px-3 bg-slate-50 rounded-xl text-slate-700 font-semibold border border-slate-100 whitespace-nowrap">
            <span className="text-emerald-700 bg-emerald-100/80 px-2 py-0.5 rounded-md font-bold shrink-0">
              {stageText}{stageDateText ? ` (${stageDateText})` : ""}
            </span>
            {registry ? (
              registry.stageLabel.replace(/\s/g, "") !== stageText.replace(/\s/g, "") && !registry.closed && (
                <>
                  <span className="text-slate-300">│</span>
                  <span className="text-slate-500 truncate">공식 표기: {registry.stageLabel}</span>
                </>
              )
            ) : (
              <>
                {zone.totalUnits > 0 && <><span className="text-slate-300">│</span><span className="shrink-0">계획 {zone.totalUnits.toLocaleString()}세대</span></>}
                {zone.generalUnits > 0 && <><span className="text-slate-300">│</span><span className="shrink-0">일반분양 {zone.generalUnits.toLocaleString()}세대 ({zone.generalRatio}%)</span></>}
                {zone.builder && <><span className="text-slate-300">│</span><span className="text-slate-600 truncate">시공 {zone.builder}</span></>}
              </>
            )}
          </div>

          {registry && (
            <p className="text-[11px] leading-relaxed text-slate-500 px-1">
              공식 정비구역 경계·단계·고시 자료로 만든 요약입니다. 세대수·시공사·분담금은 아직 정리되지 않았고, 실거래는 같은 법정동 기준입니다.
            </p>
          )}

          {!registry && (
            <p className="text-[11px] leading-relaxed text-slate-500 px-1">
              세대수·시공사는 공개 자료로 정리한 계획 기준이라 인허가 과정에서 바뀔 수 있습니다.
            </p>
          )}

          {/* 퀵 지표 뱃지 */}
          <div className="flex items-center gap-2 overflow-x-auto text-xs scrollbar-none pb-0.5 whitespace-nowrap">
            <div className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold flex items-center gap-1 shrink-0">
              <span>매물</span>
              <span className="text-blue-600 font-bold">{zone.approvedListingCount==null?"—":zone.approvedListingCount+"건"}</span>
            </div>
            {zone.market && <>
              <div className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold flex items-center gap-1 shrink-0">
                <span>{marketScope(zone.market)} 매매</span>
                <span className="text-slate-900 font-bold">{eokShort(zone.market.low)}~{eokShort(zone.market.high)}</span>
              </div>
              {zone.market.landPerPyeong && (
                <div className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold flex items-center gap-1 shrink-0">
                  <span>대지 평당</span>
                  <span className="text-slate-900 font-bold">{zone.market.landPerPyeong.toLocaleString()}만원</span>
                </div>
              )}
            </>}
          </div>
        </div>

        <div className="px-4"><RenewalMarket key={zone.id} id={zone.id}/></div>
        {/* 스티키 탭 네비게이션: 요약 카드를 지나면 최상단에 고정되어 섹션 탐색을 돕습니다 */}
        <div className="flex border-b border-slate-200 bg-white/95 backdrop-blur-md sticky top-0 z-20 px-3 overflow-x-auto scrollbar-none text-xs sm:text-sm font-bold shadow-2xs shrink-0 whitespace-nowrap">
          {sections.map((sec) => (
            <button
              key={sec.id}
              onClick={() => scrollToSection(sec.id)}
              className={`py-2.5 sm:py-3 px-2.5 shrink-0 border-b-2 transition-all whitespace-nowrap cursor-pointer ${
                activeSection === sec.id
                  ? "border-blue-600 text-blue-600"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              {sec.label}
              {sec.id === "section-trades" && ` (${allMergedTransactions.length})`}
              {sec.id === "section-notices" && ` (${zone.notices.length})`}
            </button>
          ))}
        </div>

        {/* 본문 섹션들 */}
        <div className="p-4 sm:p-6 space-y-10">
        {/* -------------------------------------------------------- */}
        {/* [섹션 1] 실거래 정보 */}
        {/* -------------------------------------------------------- */}
        {/* -------------------------------------------------------- */}
        {/* [섹션 1] 실거래 정보 */}
        {/* -------------------------------------------------------- */}
        <section id="section-trades" className="space-y-4 pt-1">
          <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                <span>💰</span> 실거래 시세 및 내역
                <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-700">
                  {allMergedTransactions.length}건
                </span>
              </h3>
              {liveDong && (
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                  {liveDong} 실거래
                </span>
              )}
              {liveApiActive && (
                <span className="hidden sm:inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                  국토교통부 신고 자료
                </span>
              )}
              {isLiveLoading && (
                <span className="text-[10px] text-blue-500 animate-spin">⏳</span>
              )}
            </div>
            {isLoggedIn && (
              <span className="text-[11px] font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                ✓ {user?.name || "회원"}님 로그인됨
              </span>
            )}
          </div>

          {/* 🌟 [1] 재개발닷컴 스타일: 실거래가 추이 그래프를 가장 위에 배치 */}
          <RedevelopmentPriceTrendChart
            loading={isLiveLoading}
            transactions={allMergedTransactions}
            currentStageName={stageText}
          />

          {/* 연식별 대지지분 평당가 요약 박스 (국토교통부 실거래 기반 실시간 산출) */}
          {!isAptZone && <div className="bg-slate-50 rounded-2xl p-3.5 border border-slate-200">
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-blue-600"></span>
                대지지분 평당가 시세 {liveDong ? `(${liveDong})` : ""}
              </span>
              <span className="text-[11px] text-slate-400">단위: 만원/평</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-center">
              <div className="bg-white px-1.5 py-2.5 rounded-xl border border-slate-200 shadow-2xs">
                <div className="text-[10.5px] sm:text-[11px] font-semibold text-emerald-700 whitespace-nowrap tracking-tight">다세대 ~10년</div>
                <div className="text-sm font-black text-slate-800 mt-1">
                  {livePriceByAge?.villaUnder10Year
                    ? `${livePriceByAge.villaUnder10Year.toLocaleString()}`
                    : "-"}
                </div>
              </div>
              <div className="bg-white px-1.5 py-2.5 rounded-xl border border-slate-200 shadow-2xs">
                <div className="text-[10.5px] sm:text-[11px] font-semibold text-teal-700 whitespace-nowrap tracking-tight">다세대 11~30년</div>
                <div className="text-sm font-black text-blue-600 mt-1">
                  {livePriceByAge?.villa11To30Year
                    ? `${livePriceByAge.villa11To30Year.toLocaleString()}`
                    : "-"}
                </div>
              </div>
              <div className="bg-white px-1.5 py-2.5 rounded-xl border border-slate-200 shadow-2xs">
                <div className="text-[10.5px] sm:text-[11px] font-semibold text-indigo-700 whitespace-nowrap tracking-tight">다세대 31년~</div>
                <div className="text-sm font-black text-indigo-900 mt-1">
                  {livePriceByAge?.villaOver30Year
                    ? `${livePriceByAge.villaOver30Year.toLocaleString()}`
                    : "-"}
                </div>
              </div>
              <div className="bg-white px-1.5 py-2.5 rounded-xl border border-slate-200 shadow-2xs">
                <div className="text-[10.5px] sm:text-[11px] font-semibold text-amber-700 whitespace-nowrap tracking-tight">단독·다가구</div>
                <div className="text-sm font-black text-amber-900 mt-1">
                  {livePriceByAge?.singleHouse
                    ? `${livePriceByAge.singleHouse.toLocaleString()}`
                    : "-"}
                </div>
              </div>
            </div>
            <div className="text-[11px] text-slate-500 mt-2 text-center tracking-tight whitespace-nowrap overflow-hidden text-ellipsis">
              재개발 투자는 건물 면적보다 권리가액의 기초가 되는 <strong className="text-slate-700 font-semibold">대지지분과 평당 단가</strong>가 핵심 지표입니다.
            </div>
          </div>}



          {/* 🌟 [2] 재개발닷컴 스타일 실거래 목록 표 */}
          <div className="overflow-x-auto border border-slate-200 rounded-2xl bg-white shadow-2xs">
            <table className="w-full text-xs text-left min-w-[420px]">
              <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200 text-[11px]">
                <tr>
                  <th className="py-2.5 px-3 whitespace-nowrap">계약일</th>
                  <th className="py-2.5 px-2.5 whitespace-nowrap">유형</th>
                  <th className="py-2.5 px-3">소재지</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">매매가</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">대지지분</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(showAllTransactions
                  ? filteredTransactions
                  : filteredTransactions.slice(0, 5)
                ).map((tx) => {
                  const shortDate = tx.date.startsWith("20") ? tx.date.slice(2) : tx.date;
                  return (
                    <tr
                      key={tx.id}
                      className="hover:bg-blue-50/40 transition-colors"
                    >
                      <td className="py-3 px-3 whitespace-nowrap text-slate-600 font-semibold align-top text-[11px]">
                        {shortDate}
                      </td>
                      <td className="py-3 px-2.5 whitespace-nowrap align-top">
                        <div className="font-bold text-slate-800">{tx.type}</div>
                        <div className="text-[10px] text-emerald-600 font-bold mt-0.5">
                          {tx.builtYear ? `${tx.builtYear}년` : ""}
                        </div>
                      </td>
                      <td className="py-3 px-3 align-top">
                        <div className="font-bold text-slate-900 leading-tight flex items-center gap-1.5 flex-wrap">
                          {tx.addressDetail}
                          {tx.isZoneJibun && (
                            <span className="text-[9px] font-extrabold px-1.5 py-0.5 bg-amber-100 text-amber-800 rounded">
                              구역내
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          전용 {tx.exclusivePyeong}평
                          {tx.floor && ` · ${tx.floor}`}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap align-top">
                        <div className="font-black text-slate-900 text-sm">
                          {eokText(tx.tradePriceManwon)}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap align-top">
                        <div className="font-bold text-blue-600 text-xs">
                          {tx.landPricePerPyeongManwon
                            ? `${tx.landPricePerPyeongManwon.toLocaleString()}만/평`
                            : "-"}
                        </div>
                        <div className="text-[10px] text-slate-500 font-medium mt-0.5">
                          {tx.landPyeong ? `${tx.landPyeong}평` : ""}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredTransactions.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-400 text-xs">
                      {isLiveLoading ? "실거래를 불러오는 중입니다." : jibunFilter ? "입력한 지번의 거래가 없습니다." : "최근 1년 동안 신고된 거래가 없습니다."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* 🌟 [3] '더보기' 버튼 (회원가입한 사람 한정 열람 가능) */}
          {!showAllTransactions && filteredTransactions.length > 5 && (
            <div className="text-center pt-1">
              <button
                onClick={() => {
                  if (!isLoggedIn) {
                    setIsAuthModalOpen(true);
                  } else {
                    setShowAllTransactions(true);
                  }
                }}
                className="px-8 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-[0.98] text-white font-bold text-xs shadow-md transition-all inline-flex items-center gap-1.5"
              >
                <span>더보기</span>
                <span className="text-[10px] opacity-80">({filteredTransactions.length - 5}건 더보기)</span>
                <span>▾</span>
              </button>
              {!isLoggedIn && (
                <p className="text-[10px] text-slate-400 mt-1">
                  🔒 로그인하면 최근 1년 실거래를 모두 볼 수 있습니다.
                </p>
              )}
            </div>
          )}

          {/* 지번·유형으로 거르기 */}
          <input
            type="search"
            aria-label="지번으로 거래 찾기"
            placeholder="지번으로 찾기 (예: 231-454)"
            value={jibunFilter}
            onChange={(e) => setJibunFilter(e.target.value)}
            className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
          />
        </section>

        {/* -------------------------------------------------------- */}
        {/* [섹션 2] 사업진행현황 */}
        {/* -------------------------------------------------------- */}
        <section id="section-progress" className="space-y-4 pt-4 border-t border-slate-200">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
              <span>🚀</span> 사업진행현황
              <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
                현재: {stageText}
              </span>
            </h3>
            <span className="text-xs text-slate-400 font-medium">
              고시일: {stageDateText || "미확인"}
            </span>
          </div>

          <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs text-slate-500 font-medium">현재 정비사업 단계</span>
                <div className="text-lg font-black text-slate-900 mt-0.5">
                  {stageText}
                </div>
              </div>
              <div className="text-right">
                <span className="text-xs text-slate-500 font-medium">최근 결정/고시</span>
                <div className="text-sm font-bold text-emerald-600 mt-0.5">
                  {stageDateText || "일자 미확인"}
                </div>
              </div>
            </div>
          </div>

          {registry?.closed && (
            <div className="text-xs bg-rose-50 text-rose-700 p-3 rounded-xl border border-rose-200 font-semibold">
              공식 자료상 &lsquo;{registry.stageLabel}&rsquo; 상태인 사업입니다. 투자 판단 전 구청에 현재 추진 여부를 확인하세요.
            </div>
          )}

          {/* 타임라인 단계 리스트 */}
          <div className="space-y-0">
            {zone.stages.map((stage, idx) => {
              const isPassed = stage.isCompleted && !stage.isCurrent;
              const isLast = idx === zone.stages.length - 1;

              return (
                <div key={idx} className="flex items-start gap-3 relative">
                  {/* 좌측: 선과 원이 완벽하게 겹치는 타임라인 축 */}
                  <div className="flex flex-col items-center self-stretch shrink-0 w-5 relative">
                    {/* 상단 연결선: 원의 상단 중심까지 연결 (첫 번째 아이템은 카드 패딩 높이만큼 공간 확보) */}
                    {idx > 0 ? (
                      <div className="w-0.5 h-3.5 bg-slate-200 shrink-0" />
                    ) : (
                      <div className="h-3.5 shrink-0" />
                    )}

                    {/* 원: 우측 카드의 텍스트 첫 행(정비구역지정 등)과 정확히 동일한 수직 행 높이 */}
                    <div className="h-5 flex items-center justify-center shrink-0 z-10">
                      <div
                        className={`w-3.5 h-3.5 rounded-full border-2 transition-all ${
                          stage.isCurrent
                            ? "bg-blue-600 border-white ring-4 ring-blue-100 shadow-xs scale-110"
                            : isPassed
                            ? "bg-emerald-500 border-white shadow-2xs"
                            : "bg-slate-300 border-white"
                        }`}
                      />
                    </div>

                    {/* 하단 연결선: 원의 하단부터 다음 단계까지 매끄럽게 연결 */}
                    {!isLast && (
                      <div className="w-0.5 flex-1 bg-slate-200" />
                    )}
                  </div>

                  {/* 우측: 카드 컨텐츠 */}
                  <div
                    className={`flex-1 p-3.5 rounded-xl border mb-3 transition-all ${
                      stage.isCurrent
                        ? "bg-blue-50/50 border-blue-200 shadow-2xs"
                        : "bg-white border-slate-200"
                    }`}
                  >
                    <div className="flex items-center justify-between min-h-5">
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-sm font-bold ${
                            stage.isCurrent
                              ? "text-blue-700"
                              : isPassed
                              ? "text-slate-800"
                              : "text-slate-400"
                          }`}
                        >
                          {stage.name}
                        </span>
                        {stage.isCurrent && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-blue-100 text-blue-700 animate-pulse">
                            현재 단계
                          </span>
                        )}
                        {isPassed && (
                          <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-emerald-50 text-emerald-600">
                            완료
                          </span>
                        )}
                      </div>
                      {stage.date && (
                        <span className="text-xs font-semibold text-slate-500">
                          {stage.date}
                        </span>
                      )}
                    </div>

                    {stage.description && (
                      <p className="text-xs text-slate-600 mt-1.5 bg-slate-50 p-2 rounded-lg border border-slate-100">
                        {stage.description}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* -------------------------------------------------------- */}
        {/* [섹션 4] 입지 & 인근 비교 */}
        {/* -------------------------------------------------------- */}
        <section id="section-surroundings" className="space-y-4 pt-4 border-t border-slate-200">
          <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
            <span>📍</span> 입지 & 인근 구역/아파트 비교
          </h3>

          {/* 인근 구역·아파트 비교표 (모든 구역: 비슷한 정비사업 + 가장 가까운 아파트) */}
          <RenewalCompareTable zone={zone} />

          {/* 학군 및 대중교통 (자료가 없으면 구역 좌표로 주변 학교·역을 찾아 채운다) */}
          <ZoneSurroundings zone={zone} />

        </section>

        {/* -------------------------------------------------------- */}
        {/* [섹션 5] 분담금 & 수익률 계산기 */}
        {/* -------------------------------------------------------- */}
        {!registry && <section id="section-calculator" className="space-y-4 pt-4 border-t border-slate-200">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
              <span>🧮</span> 조합원 분담금 계산기
            </h3>
          </div>
          <RedevelopmentInvestmentCalculator zone={zone} />
        </section>}

        {/* -------------------------------------------------------- */}
        {/* [섹션 6] 고시·공고 & 보도자료 */}
        {/* -------------------------------------------------------- */}
        <section id="section-notices" className="space-y-4 pt-4 border-t border-slate-200">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
              <span>📢</span> 고시·공고 및 보도자료
              <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-700">
                {zone.notices.length}건
              </span>
            </h3>
          </div>

          {/* 필터 칩 */}
          <div className="flex gap-1.5 overflow-x-auto text-xs pb-1">
            {["전체", "고시", "공고", "보도자료", "결재문서"].map((type) => (
              <button
                key={type}
                onClick={() => setNoticeTypeFilter(type)}
                className={`px-3 py-1.5 rounded-xl font-semibold transition-colors ${
                  noticeTypeFilter === type
                    ? "bg-blue-600 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {type}
              </button>
            ))}
          </div>

          {/* 목록 */}
          <div className="space-y-2.5">
            {filteredNotices.map((notice) => (
              <div
                key={notice.id}
                className="p-4 rounded-xl border border-slate-200 hover:border-blue-400 hover:shadow-2xs transition-all bg-white"
              >
                <div className="flex items-center gap-2 mb-1.5 text-[11px]">
                  <span className="font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded">
                    {notice.type}
                  </span>
                  <span className="text-slate-500">{notice.org}</span>
                  <span className="text-slate-300">•</span>
                  <span className="text-slate-400">{notice.date}</span>
                  {notice.isNew && (
                    <span className="px-1.5 py-0.2 rounded-full text-[10px] font-black bg-red-100 text-red-600">
                      NEW
                    </span>
                  )}
                </div>
                <h4 className="text-sm font-bold text-slate-900 leading-snug">
                  {notice.link ? <a href={notice.link} target="_blank" rel="noreferrer" className="hover:text-blue-700 hover:underline">{notice.title} ↗</a> : notice.title}
                </h4>
              </div>
            ))}
            {filteredNotices.length === 0 && (
              <div className="py-8 text-center text-slate-400 text-xs">
                {zone.notices.length ? "이 종류의 고시·공고가 없습니다." : "이 구역에 연결된 공식 고시가 아직 없습니다."}
              </div>
            )}
          </div>

          {/* 외부 관련 자료실 링크 */}
          {zone.documents && zone.documents.length > 0 && (
            <div className="pt-3 border-t border-slate-100">
              <h4 className="text-xs font-bold text-slate-700 mb-2">📁 관련 자료 및 외부 링크</h4>
              <div className="space-y-1.5">
                {zone.documents.map((doc, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between p-2.5 bg-slate-50 rounded-xl text-xs text-slate-700 hover:bg-slate-100 transition-colors"
                  >
                    <span className="font-medium">{doc.title}</span>
                    {doc.url ? (
                      <a
                        href={doc.url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-blue-600 font-bold hover:underline"
                      >
                        열기 ↗
                      </a>
                    ) : (
                      <span className="text-slate-400 text-[11px]">첨부 문서</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* -------------------------------------------------------- */}
        {/* [섹션 7] FAQ (자주 묻는 질문) */}
        {/* -------------------------------------------------------- */}
        <section id="section-faq" className="space-y-4 pt-4 border-t border-slate-200 pb-10">
          <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
            <span>❓</span> 자주 묻는 질문 (FAQ)
          </h3>

          <div className="space-y-3">
            {(() => {
              const isReconstruction = zone.type === "재건축";
              const fallbackFaqs = isReconstruction
                ? [
                    {
                      question: `${zone.name} 재건축 초과이익환수제(재초환)와 추가분담금은 어떻게 계산되나요?`,
                      answer: "종후자산(조합원 분양가)에서 권리가액(감정평가액 × 비례율)을 뺀 금액이 추가분담금이며, 초과이익 발생 시 재초환 부담금이 별도 부과될 수 있습니다.",
                      detail: "재건축은 기존 아파트의 대지지분과 용적률(일반분양 비율), 최근 공사비 변동에 따라 비례율과 분담금이 달라집니다. 관리처분인가 시점에 확정 분담금과 부담금 부과 여부가 구체화됩니다.",
                    },
                    {
                      question: "조합원 지위 양도 제한과 입주권 승계 조건은 어떻게 되나요?",
                      answer: "규제지역(투기과열지구) 지정 여부와 조합설립인가 이후 보유 기간에 따라 지위 양도 가능 여부가 달라집니다.",
                      detail: "투기과열지구 내 재건축은 조합설립인가 이후 매수 시 원칙적으로 조합원 지위 양도가 제한되지만, 10년 이상 소유·5년 이상 거주 등 예외 요건을 충족하거나 비규제지역인 경우 입주권 승계가 가능합니다.",
                    },
                    {
                      question: `현재 '${stageText}' 단계에서 입주까지 예상 소요 기간은 얼마나 걸리나요?`,
                      answer: "정비구역 지정부터 입주까지는 통상 8~12년 정도 소요되며, 사업시행인가 이후에도 관리처분·이주·착공 절차가 이어집니다.",
                      detail: "시공사 선정 및 공사비 협상, 지자체 인허가 일정에 따라 단지별로 1~3년 이상 차이가 발생할 수 있으므로 조합 공고와 고시문을 함께 확인하시기 바랍니다.",
                    },
                  ]
                : [
                    {
                      question: `${zone.name} 매수 전 '권리산정기준일'은 왜 반드시 확인해야 하나요?`,
                      answer: "권리산정기준일 이후 신축(지분 쪼개기) 또는 필지 분할된 매물은 조합원 입주권이 나오지 않고 현금청산 대상이 될 수 있습니다.",
                      detail: "재개발·가로주택정비·모아타운 구역은 지자체가 고시한 권리산정기준일 기준으로 분양 자격을 판단합니다. 계약 전 건축물대장 사용승인일과 토지분할 이력을 꼭 대조하세요.",
                    },
                    {
                      question: "초기 투자금 외에 감정평가액·비례율·추가분담금은 어떻게 산정되나요?",
                      answer: "실제 총 투자금은 '매매가 + 예상 추가분담금(조합원 분양가 - 감정평가액 × 비례율)' 기준으로 계산해야 안전합니다.",
                      detail: "다세대·단독주택 등 보유 물건의 대지지분과 노후도에 따라 감정평가액이 결정되며, 일반분양 세대수 비율이 높을수록 비례율이 높아져 분담금 부담이 줄어듭니다.",
                    },
                    {
                      question: `현재 '${stageText}' 단계에서 실거주 또는 전세 승계(갭투자) 시 주의할 점은 무엇인가요?`,
                      answer: "이주·철거가 가까워질수록 전세 만기를 맞추기 어렵고, 철거 후에는 이주비 대출 외 주택담보대출 조건이 달라질 수 있습니다.",
                      detail: "관리처분인가 이후에는 구역 내 거주 기간과 상관없이 이주 일정에 맞춰 퇴거해야 하므로, 임차인의 계약갱신청구권·명도 특약과 보유 자금 계획을 사전에 점검하는 것이 좋습니다.",
                    },
                  ];

              const faqItems = fallbackFaqs;

              return faqItems.map((item, idx) => {
                const isExpanded = expandedFaqIndex === idx;
                return (
                  <div
                    key={idx}
                    className="border border-slate-200 rounded-2xl overflow-hidden bg-white shadow-2xs"
                  >
                    <button
                      onClick={() => setExpandedFaqIndex(isExpanded ? null : idx)}
                      className="w-full p-4 text-left flex items-center justify-between hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-blue-600 font-black text-sm">Q.</span>
                        <span className="text-xs sm:text-sm font-bold text-slate-900">
                          {item.question}
                        </span>
                      </div>
                      <span className="text-slate-400 text-xs shrink-0 ml-2">
                        {isExpanded ? "▲" : "▼"}
                      </span>
                    </button>
                    {isExpanded && (
                      <div className="px-4 pb-4 pt-1 bg-slate-50 border-t border-slate-100 text-xs text-slate-700 space-y-2">
                        <div className="font-bold text-blue-700">
                          👉 {item.answer}
                        </div>
                        {item.detail && (
                          <p className="text-slate-600 leading-relaxed">
                            {item.detail}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                );
              });
            })()}
          </div>
        </section>

        {/* -------------------------------------------------------- */}
        {/* [섹션 7.5] 구역 커뮤니티 (자주 묻는 질문 밑) */}
        {/* -------------------------------------------------------- */}
        <section id="section-community">
          <RedevelopmentCommunitySection
            zoneName={zone.name}
            zoneId={zone.id}
            zoneStep={zone.status}
            zoneLocation={zone.address}
          />
        </section>

        {/* -------------------------------------------------------- */}
        {/* [섹션 8] 데이터 출처 & 사업자정보 & 법적 고지 (재개발닷컴 원문 동일) */}
        {/* -------------------------------------------------------- */}
        <section id="section-source" className="pt-2">
          <RedevelopmentFooter />
        </section>
        </div>
      </div>

      {/* 간편회원가입 모달 */}
      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        onSuccess={handleAuthSuccess}
        title="최근 1년 실거래 전체 보기"
        subtitle="로그인하면 이 구역의 최근 1년 실거래를 모두 볼 수 있습니다."
      />
    </div>
  );
}
