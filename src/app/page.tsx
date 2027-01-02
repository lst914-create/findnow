"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import type { Apartment } from "@/lib/apartments";
import { loadAllApartments } from "@/lib/aptCatalog";
import ApartmentAutocompleteInput from "@/components/ApartmentAutocompleteInput";
import type { UnifiedSearchOutput } from "@/lib/unifiedSearch";
import UnifiedSearchResultsView from "@/components/UnifiedSearchResultsView";
import HomeSidePanel from "@/components/HomeSidePanel";
import SiteFooter from "@/components/SiteFooter";
import UnifiedAuthModal from "@/components/UnifiedAuthModal";
import { InquiryBadge } from "@/components/InquiryNotice";
import MyProfileModal from "@/components/MyProfileModal";
import ApartmentListingCard from "@/components/ApartmentListingCard";
import { useR2MarkerPrices } from "@/hooks/useR2MarkerPrices";
import { getStoredUser, signOut } from "@/lib/authStore";
import { UserProfile, UserRole } from "@/types/auth";
import { formatPriceToKorean, isRentalOnlyApt } from "@/lib/representativePrice";

const AptMap = dynamic(() => import("@/components/AptMap"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full min-h-[320px] bg-slate-100 relative overflow-hidden flex items-center justify-center">
      <div className="absolute inset-0 opacity-40 bg-[radial-gradient(#cbd5e1_1px,transparent_1px)] [background-size:16px_16px]" />
      {/* 지도는 브라우저에서만 그려지므로, 검색엔진이 읽는 초기 HTML에는 로딩 문구 대신 지도 안내를 둔다 */}
      <div className="relative z-10 max-w-sm rounded-2xl border border-slate-200 bg-white/90 px-5 py-4 text-center shadow-sm backdrop-blur-xs">
        <p className="text-sm font-black text-slate-800">전국 아파트 실거래가 지도</p>
        <p className="mt-1 text-xs leading-relaxed text-slate-500">지도에서 단지를 누르면 최근 매매·전세·월세 실거래가와 시세 흐름을 바로 볼 수 있어요.</p>
      </div>
    </div>
  ),
});

const NO_APARTMENTS: Apartment[] = [];

const QUICK_TAGS = [
  { label: "전체", icon: "🏢", query: "" },
  { label: "서울", icon: "🏙️", query: "서울" },
  { label: "경기", icon: "🏘️", query: "경기" },
  { label: "인천", icon: "🌊", query: "인천" },
  { label: "부산", icon: "🏖️", query: "부산" },
  { label: "대구", icon: "🌳", query: "대구" },
  { label: "대전/세종", icon: "🏛️", query: "대전 세종" },
  { label: "한강변", icon: "🌊", query: "한강" },
  { label: "역세권", icon: "🚇", query: "역세권" },
  { label: "신축", icon: "✨", query: "신축" },
  { label: "대단지", icon: "🏗️", query: "대단지" },
  { label: "초품아", icon: "🏫", query: "초품아" },
];

const NAV_ITEMS = [
  { label: "아파트 찾기", href: "/search", icon: "🏢" },
  { label: "재개발", href: "/redevelopment", icon: "🔨" },
  { label: "분양·청약", href: "/subscriptions", icon: "📅" },
  { label: "지역정보", href: "/regional", icon: "📍" },
  { label: "부동산 가이드", href: "/insights", icon: "📘" },
  { label: "부동산뉴스", href: "/news", icon: "📰" },
  { label: "커뮤니티", href: "/community", icon: "💬" },
  { label: "요금제 안내", href: "/pricing", icon: "💎" },
  { label: "내 문의함", href: "/inquiries", icon: "📩" },
];

import { KNOWN_STATIONS } from "@/lib/searchGeoHelper";
import { openWatchlist } from "@/lib/watchlistStore";

const STOP_WORDS = new Set([
  "아파트", "단지", "가장", "가까운", "근처", "주변", "어디", "정보", "시세",
  "추천", "찾아줘", "있는", "원해", "좋은", "살기", "입구", "인근", "도보",
  "역에서", "역이랑", "역근처", "역주변", "에서", "으로", "이랑", "하고", "과", "와",
  // 거리 / 시간 / 범위 불용어 (오탐 원천 차단)
  "거리", "거리의", "분", "10분", "5분", "3분", "7분", "15분", "20분",
  "이내", "이하", "미만", "이상", "초과", "밑으로", "위로", "안으로", "정도",
  "대", "원", "억"
]);

interface ParsedSearchQuery {
  keywords: string[];
  stationName?: string;
  maxWalkMinutes?: number;
  isNearSearch: boolean;
  isHangangSearch: boolean;
  isStationNearSearch: boolean;
  tradeType?: "rent" | "sale";
  targetPriceManwon?: number;
  priceMinManwon?: number;
  priceMaxManwon?: number;
  isPriceUpperBound?: boolean;
  isPriceLowerBound?: boolean;
}

// 한국어 조사 및 불용어 제거 헬퍼
function cleanKoreanParticle(word: string): string {
  return word.replace(/(에서가장|에서|으로|이랑|하고|에게|부터|까지|에는|에|이|가|은|는|을|를|의|로|인)$/, "");
}

function extractSearchKeywords(rawQuery: string): ParsedSearchQuery {
  const trimmed = rawQuery.trim();
  if (!trimmed) {
    return {
      keywords: [],
      isNearSearch: false,
      isHangangSearch: false,
      isStationNearSearch: false,
    };
  }

  // 특수 의도 탐지
  const isHangangSearch = /(한강|리버|리버뷰|수변|강변|강조망)/i.test(trimmed);
  const isStationNearSearch = /(역세권|지하철역|전철역|역에서|역근처|역가까운)/i.test(trimmed);
  const isNearSearch = /(가장|가까운|근처|주변|인근|도보|앞|옆)/i.test(trimmed);

  // 1. 거래 형태 감지 (전세, 매매, 월세)
  let tradeType: "rent" | "sale" | undefined;
  if (/전세/i.test(trimmed)) tradeType = "rent";
  else if (/(매매|매매가)/i.test(trimmed)) tradeType = "sale";

  // 2. 가격 감지 (이내/이하/이상/대 등 정밀 파싱)
  let isPriceUpperBound = false;
  let isPriceLowerBound = false;
  let priceMinManwon: number | undefined;
  let priceMaxManwon: number | undefined;
  let targetPriceManwon: number | undefined;

  // "8억 이내", "8억 이하", "8억 미만", "8억 밑으로", "8억 안으로"
  const upperMatch = trimmed.match(/(\d+(?:\.\d+)?)\s*억\s*(?:(\d+)\s*천)?\s*(?:원)?\s*(이내|이하|미만|안으로|밑으로)/i);
  if (upperMatch) {
    const uk = parseFloat(upperMatch[1]);
    const cheon = upperMatch[2] ? parseInt(upperMatch[2], 10) : 0;
    priceMaxManwon = Math.round(uk * 10000 + cheon * 1000);
    isPriceUpperBound = true;
    targetPriceManwon = priceMaxManwon;
  }

  // "8억 이상", "8억 초과", "8억 위로", "8억 넘는"
  const lowerMatch = trimmed.match(/(\d+(?:\.\d+)?)\s*억\s*(?:(\d+)\s*천)?\s*(?:원)?\s*(이상|초과|위로|넘는)/i);
  if (lowerMatch) {
    const uk = parseFloat(lowerMatch[1]);
    const cheon = lowerMatch[2] ? parseInt(lowerMatch[2], 10) : 0;
    priceMinManwon = Math.round(uk * 10000 + cheon * 1000);
    isPriceLowerBound = true;
    targetPriceManwon = priceMinManwon;
  }

  if (!upperMatch && !lowerMatch) {
    const ukMatch = trimmed.match(/(\d+(?:\.\d+)?)\s*억\s*(?:(\d+)\s*천)?\s*(대|데|원)?/i);
    if (ukMatch) {
      const uk = parseFloat(ukMatch[1]);
      const cheon = ukMatch[2] ? parseInt(ukMatch[2], 10) : 0;
      targetPriceManwon = Math.round(uk * 10000 + cheon * 1000);

      if (ukMatch[3] === "대" || ukMatch[3] === "데") {
        priceMinManwon = Math.max(0, targetPriceManwon - 15000);
        priceMaxManwon = targetPriceManwon + 15000;
      } else {
        priceMinManwon = Math.max(0, targetPriceManwon - 10000);
        priceMaxManwon = targetPriceManwon + 10000;
      }
    }
  }

  // 3. 도보 시간 감지 ("도보 10분", "10분 거리", "초역세권")
  let maxWalkMinutes: number | undefined;
  const walkMatch = trimmed.match(/(?:도보\s*)?(\d+)\s*분(?:\s*거리|\s*이내|\s*안|\s*소요)?/i);
  if (walkMatch) {
    maxWalkMinutes = parseInt(walkMatch[1], 10);
  } else if (/초역세권/i.test(trimmed)) {
    maxWalkMinutes = 4;
  } else if (/(역세권|역근처|역인근)/i.test(trimmed)) {
    maxWalkMinutes = 8;
  }

  // 4. 역 이름 감지
  let stationName: string | undefined;
  const stationMatch = trimmed.match(/([가-힣]{2,8}역)/);
  if (stationMatch) {
    stationName = stationMatch[1];
  } else {
    for (const st of Object.keys(KNOWN_STATIONS)) {
      if (trimmed.includes(st)) {
        stationName = st.endsWith("역") ? st : `${st}역`;
        break;
      }
    }
  }

  // 5. 토큰 정제 (오탐 유발 단어 완벽 제거)
  const cleaned = trimmed
    .replace(/(\d+(?:\.\d+)?)\s*억\s*(?:(\d+)\s*천)?\s*(?:이내|이하|미만|이상|초과|안으로|밑으로|위로|대|데|원)?/gi, " ")
    .replace(/(?:도보\s*)?\d+\s*분(?:\s*거리|\s*이내|\s*안|\s*소요)?/gi, " ")
    .replace(/(도보|거리|이내|이하|이상|미만|초과|밑으로|위로|안으로|분)/gi, " ")
    .replace(/(전세|매매|월세|매매가)/gi, " ")
    .replace(/(역이랑|역에서|역근처|역주변|역인근)/gi, "역 ")
    .replace(/(가장|가까운|아파트|단지|추천|찾아줘|있는|원해|주변|어디|정보|시세|살기|좋은)/gi, " ");

  const rawTokens = trimmed.split(/\s+/);
  const cleanTokens = cleaned.split(/\s+/);

  const candidateKeywords = new Set<string>();

  [...rawTokens, ...cleanTokens].forEach((t) => {
    const word = t.trim();
    if (!word) return;

    // 조사 제거 적용
    const stripped = cleanKoreanParticle(word);
    [word, stripped].forEach((w) => {
      if (
        w.length >= 2 &&
        !STOP_WORDS.has(w) &&
        !/^(전세|매매|월세|억|억대|억데|아파트|단지|거리|도보|이내|이하|이상)$/.test(w) &&
        !/^\d+억/.test(w) &&
        !/^\d+분/.test(w)
      ) {
        candidateKeywords.add(w);
      }
    });

    if (word.endsWith("역") && word.length > 2) {
      candidateKeywords.add(word.slice(0, -1));
    }
  });

  return {
    keywords: Array.from(candidateKeywords),
    stationName,
    maxWalkMinutes,
    isNearSearch,
    isHangangSearch,
    isStationNearSearch,
    tradeType,
    targetPriceManwon,
    priceMinManwon,
    priceMaxManwon,
    isPriceUpperBound,
    isPriceLowerBound,
  };
}

function scoreApartment(apt: Apartment, queryInfo: ParsedSearchQuery): number {
  const { keywords, tradeType, priceMinManwon, priceMaxManwon, isPriceUpperBound, isPriceLowerBound, isHangangSearch } = queryInfo;

  // 1. 가격 상한/하한 엄격 필터링 (8억 이내인데 11억, 21억 아파트가 노출되는 현상 원천 차단)
  if (isPriceUpperBound && priceMaxManwon) {
    if (tradeType === "rent") {
      // 전세 거래가 없는 단지는 매매가로 어림하지 않고 뺀다
      if (!apt.rent_min || apt.rent_min > priceMaxManwon) return 0;
    } else {
      if (apt.price_min > priceMaxManwon) return 0;
    }
  }

  if (isPriceLowerBound && priceMinManwon) {
    if (tradeType === "rent") {
      if (!apt.rent_max || apt.rent_max < priceMinManwon) return 0;
    } else {
      if (apt.price_max < priceMinManwon) return 0;
    }
  }

  let score = 0;

  if (keywords.length > 0) {
    let hasLocationOrNameMatch = false;

    for (const kw of keywords) {
      const lkw = kw.toLowerCase();

      // 이름 매칭
      if (apt.name.toLowerCase().includes(lkw)) {
        score += 35;
        hasLocationOrNameMatch = true;
      }
      // 세부 동/읍/면 (예: 다산동, 대치동 등)
      if (apt.district.toLowerCase().includes(lkw)) {
        score += 40;
        hasLocationOrNameMatch = true;
      }
      // 시/도/군 (예: 남양주시, 경기)
      if (apt.region.toLowerCase().includes(lkw)) {
        score += 25;
        hasLocationOrNameMatch = true;
      }
      // 지하철역
      if (apt.station && apt.station.toLowerCase().includes(lkw)) {
        score += 35;
        hasLocationOrNameMatch = true;
      }
      // 태그 매칭
      if (apt.tags?.some((t) => t.toLowerCase().includes(lkw))) {
        score += 20;
        hasLocationOrNameMatch = true;
      }
      // 설명 매칭
      if (apt.description?.toLowerCase().includes(lkw)) {
        score += 15;
        hasLocationOrNameMatch = true;
      }
    }

    if (!hasLocationOrNameMatch) return 0;
  } else {
    score = 10;
  }

  // 한강 / 수변 특화 쿼리 시 가중치
  if (isHangangSearch) {
    const hasHangangTag = apt.tags?.some((t) => /한강|리버|수변|강변/.test(t));
    const hasHangangDesc = /한강|리버|수변|강변/.test(apt.description || "");

    if (apt.hangang_minutes !== undefined || apt.is_hangang_view) {
      score += 150;
      if (apt.hangang_minutes) {
        score += Math.max(0, (10 - apt.hangang_minutes) * 15);
      }
      if (apt.is_hangang_view) {
        score += 50;
      }
    } else if (hasHangangTag || hasHangangDesc) {
      score += 80;
    } else {
      score -= 60;
    }
  }

  // 일반 가격 매칭 가점
  if (priceMinManwon !== undefined && priceMaxManwon !== undefined && !isPriceUpperBound && !isPriceLowerBound) {
    const rentInRange = Boolean(apt.rent_min && apt.rent_max && apt.rent_min <= priceMaxManwon && apt.rent_max >= priceMinManwon);
    if (tradeType === "rent") {
      if (rentInRange) score += 35;
    } else if (tradeType === "sale") {
      if (apt.price_min <= priceMaxManwon && apt.price_max >= priceMinManwon) score += 35;
    } else {
      if (
        (apt.price_min <= priceMaxManwon && apt.price_max >= priceMinManwon) ||
        rentInRange
      ) {
        score += 25;
      }
    }
  }

  return Math.max(0, score);
}

export default function Home() {
  const [searchQuery, setSearchQuery] = useState("");
  const [apartments, setApartments] = useState<Apartment[]>(NO_APARTMENTS);
  const viewportAptsRef = useRef<Apartment[]>(NO_APARTMENTS); // 지금 지도에 보이는 단지
  const [loading, setLoading] = useState(false);
  const [searchFailed, setSearchFailed] = useState(false);
  const [selectedTag, setSelectedTag] = useState("");
  const [scrolled, setScrolled] = useState(false);
  // 휴대폰: 지도 / 왼쪽 패널(목록) 중 무엇을 보여 줄지, PC: 왼쪽 패널 접힘 여부
  const [mobileView, setMobileView] = useState<"map" | "list">("map");
  const [panelOpen, setPanelOpen] = useState(true);
  const [visibleCount, setVisibleCount] = useState(24);
  const rawVisibleApartments = useMemo(
    () => apartments.slice(0, visibleCount),
    [apartments, visibleCount]
  );
  const [isMapDriven, setIsMapDriven] = useState<boolean>(true);
  // 지도만 볼 때는 단지 목록이 화면에 없으므로 가격을 따로 부르지 않는다
  const { prices: cardPrices, loading: cardPricesLoading, error: cardPricesError } = useR2MarkerPrices(isMapDriven ? NO_APARTMENTS : rawVisibleApartments);
  const visibleApartments = useMemo(() => {
    const getCardTier = (apt: Apartment) => {
      if (isRentalOnlyApt(apt)) return 2;
      const live = cardPrices[apt.id];
      if (live) {
        if ((live.sale?.amount || 0) > 0) return 0;
        if ((live.jeonse?.amount || 0) > 0 || (live.wolse?.amount || 0) > 0) return 1;
        return 2;
      }
      if ((apt.price_min || 0) > 0) return 0;
      if ((apt.rent_min || 0) > 0) return 1;
      return 2;
    };
    return [...rawVisibleApartments].sort((a, b) => getCardTier(a) - getCardTier(b));
  }, [rawVisibleApartments, cardPrices]);
  const [mapRegionSummary, setMapRegionSummary] = useState<string>("수도권 주요 지역");
  const [mapCenter, setMapCenter] = useState<{ lat: number; lng: number } | undefined>(undefined);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  // useRef로 동기 차단 (state는 async이므로 await 후에도 콜백이 이전 값 읽는 race condition 방지)
  const isMapDrivenRef = useRef<boolean>(true);
  const [searchResultStats, setSearchResultStats] = useState<null | {
    count: number;
    avgPrice: number;
    avgRent: number;
    minPrice: number;
    maxPrice: number;
    avgJeonseRatio: number;
    topRegion: string;
    avgHousehold: number;
  }>(null);
  const [lastSearchLabel, setLastSearchLabel] = useState<string>("");
  const [unifiedResults, setUnifiedResults] = useState<UnifiedSearchOutput | null>(null);

  // 인증 및 요금제 모달 상태
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<"login" | "signup" | "pricing">("login");
  const [authInitialRole, setAuthInitialRole] = useState<UserRole>("general");
  const [profileModalOpen, setProfileModalOpen] = useState(false);

  useEffect(() => {
    setCurrentUser(getStoredUser());
    const handleAuthChange = () => setCurrentUser(getStoredUser());
    window.addEventListener("chajwo-auth-change", handleAuthChange);
    return () => window.removeEventListener("chajwo-auth-change", handleAuthChange);
  }, []);

  const openAuth = (authMode: "login" | "signup" | "pricing", role: UserRole = "general") => {
    setAuthModalMode(authMode);
    setAuthInitialRole(role);
    setAuthModalOpen(true);
    setMobileMenuOpen(false);
  };

  const handleLogout = () => {
    void signOut();
  };

  // 지도 이동 시 해당 뷰포트 내 아파트 단지 목록으로 하단 리스트 실시간 동기화
  // isMapDrivenRef (동기 ref)를 기반으로 차단 → 검색 중/후 덮어쓰기 완전 차단
  const handleViewportApartmentsChange = (viewportApts: Apartment[], regionSummary?: string) => {
    if (regionSummary) setMapRegionSummary(regionSummary);
    if (viewportApts.length > 0) viewportAptsRef.current = viewportApts;
    if (isMapDrivenRef.current && viewportApts.length > 0) {
      setApartments(viewportApts);
    }
  };

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 20);
    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  // 검색하면 왼쪽 패널에 결과를 보여 준다 (휴대폰은 목록 화면으로 전환, 패널은 맨 위로)
  const scrollToResults = () => {
    setPanelOpen(true);
    setMobileView("list");
    setTimeout(() => document.getElementById("home-panel-scroll")?.scrollTo({ top: 0, behavior: "smooth" }), 150);
  };

  const fetchApartments = async (keyword = searchQuery, tag = selectedTag) => {
    setLoading(true);
    setSearchFailed(false);
    setVisibleCount(24);
    // 지도 연동 즉시 차단 (ref 동기 업데이트 → await 완료 후에도 지도 콜백이 덮어쓰기 불가)
    isMapDrivenRef.current = false;
    setIsMapDriven(false);
    const rawTrim = keyword.trim();

    // 전국 단지 목록은 검색할 때만 받는다 (검색칸을 누르면 미리 받기 시작한다)
    let everyApt: Apartment[];
    try {
      everyApt = await loadAllApartments();
    } catch (err) {
      console.error("Apartment catalog load error:", err);
      setSearchFailed(true);
      setApartments(NO_APARTMENTS);
      setUnifiedResults(null);
      setSearchResultStats(null);
      setLoading(false);
      return;
    }

    // 🌟 올인원 통합 검색 수행 (아파트, 재개발, 청약, 지역명소 종합 탐색)
    let unifiedRes: UnifiedSearchOutput | null = null;
    if (rawTrim) {
      try {
        const { executeUnifiedSearch } = await import("@/lib/unifiedSearch");
        unifiedRes = await executeUnifiedSearch(rawTrim, everyApt);
        setUnifiedResults(unifiedRes);
      } catch (err) {
        console.error("Unified search execution error:", err);
      }
    } else {
      setUnifiedResults(null);
    }

    const queryInfo = extractSearchKeywords(rawTrim);
    const { keywords, isNearSearch } = queryInfo;

    let filtered = everyApt;
    let targetCenter: { lat: number; lng: number } | null = null;

    if (rawTrim) {
      // 통합 검색 결과를 목록·지도에 그대로 쓴다. 따로 다시 찾으면 총건수·목록·지도 지역이 서로 달라진다.
      if (unifiedRes && (unifiedRes.apartments.length > 0 || unifiedRes.counts.total > 0)) {
        filtered = unifiedRes.apartments;
        targetCenter = unifiedRes.center;
      } else if (keywords.length > 0 || queryInfo.targetPriceManwon !== undefined) {
        // 2. 일반 자연어 키워드/지역/단지명 스코어링 검색 (가격 조건 엄격 적용)
        const scored = everyApt
          .map((apt) => ({ apt, score: scoreApartment(apt, queryInfo) }))
          .filter((item) => item.score > 0);

        scored.sort((a, b) => {
          if (queryInfo.isHangangSearch) {
            const aRiver = a.apt.hangang_minutes ?? (a.apt.tags?.some((t) => t.includes("한강")) ? 7 : 99);
            const bRiver = b.apt.hangang_minutes ?? (b.apt.tags?.some((t) => t.includes("한강")) ? 7 : 99);
            if (aRiver !== bRiver) return aRiver - bRiver;
          }

          if (b.score !== a.score) return b.score - a.score;

          if (queryInfo.isStationNearSearch) {
            return (a.apt.walk_minutes || 99) - (b.apt.walk_minutes || 99);
          }

          if (queryInfo.isNearSearch && !queryInfo.isHangangSearch) {
            return (a.apt.walk_minutes || 99) - (b.apt.walk_minutes || 99);
          }
          return 0;
        });

        filtered = scored.map((item) => item.apt);
        // 통합 검색이 못 찾아 조건 점수로 찾은 경우에도 같은 목록·건수를 보여 준다
        if (unifiedRes && filtered.length) {
          const base = unifiedRes;
          const first = filtered.find((a) => a.lat && a.lng);
          setUnifiedResults({
            ...base,
            apartments: filtered,
            center: first ? { lat: first.lat!, lng: first.lng! } : null,
            counts: { ...base.counts, apt: filtered.length, total: filtered.length },
            explanation: {
              ...base.explanation,
              funnel: [],
              verdict: { tone: "relaxed", title: `비슷한 조건의 단지 ${filtered.length.toLocaleString()}곳`, message: "이름이 정확히 맞는 곳은 없어 검색어와 관련된 단지를 보여드려요. 지역명을 함께 적으면 더 정확해요." },
            },
          });
        } else if (unifiedRes) {
          filtered = [];
        }
      }
    }

    if (tag && tag !== "전체") {
      if (tag === "서울" || tag === "경기") {
        filtered = filtered.filter((apt) => apt.region.includes(tag));
      } else if (tag === "한강" || tag === "한강변") {
        filtered = filtered.filter(
          (apt) => apt.hangang_dist || apt.is_hangang_view || apt.tags?.some((t) => /한강|리버|수변|강변/.test(t))
        );
      } else if (tag === "역세권") {
        filtered = filtered.filter(
          (apt) => apt.tags?.includes("역세권")
        );
      } else if (tag === "신축") {
        filtered = filtered.filter((apt) => (apt.built_year ?? 0) >= 2019 || apt.tags?.includes("신축"));
      } else if (tag === "대단지") {
        filtered = filtered.filter((apt) => apt.household_count >= 1000 || apt.tags?.includes("대단지"));
      } else if (tag === "초품아") {
        filtered = filtered.filter((apt) => apt.tags?.includes("초품아"));
      } else {
        filtered = filtered.filter((apt) => apt.tags?.includes(tag));
      }
    }

    setApartments(filtered);

    // 검색 결과 중심 좌표 연동 (지하철역이 없더라도 검색된 아파트들의 중심 위치로 지도 이동)
    if (!targetCenter && filtered.length > 0) {
      const validApts = filtered.filter((a) => a.lat && a.lng);
      if (validApts.length > 0) {
        const sample = validApts.slice(0, Math.min(6, validApts.length));
        const avgLat = sample.reduce((sum, a) => sum + (a.lat ?? 0), 0) / sample.length;
        const avgLng = sample.reduce((sum, a) => sum + (a.lng ?? 0), 0) / sample.length;
        targetCenter = { lat: avgLat, lng: avgLng };
      }
    }

    if (targetCenter) {
      setMapCenter(targetCenter);
    }

    // 검색 결과 통계 계산
    if (filtered.length > 0) {
      const total = filtered.length;
      const avgPrice = Math.round(filtered.reduce((s, a) => s + (a.price_min + a.price_max) / 2, 0) / total);
      // 전세 신고가 있는 단지만 평균에 넣는다
      const rented = filtered.flatMap((a) => (a.rent_min && a.rent_max && a.price_min ? [{ rent_min: a.rent_min, rent_max: a.rent_max, price_min: a.price_min }] : []));
      const avgRent = rented.length ? Math.round(rented.reduce((s, a) => s + (a.rent_min + a.rent_max) / 2, 0) / rented.length) : 0;
      const minPrice = Math.min(...filtered.map((a) => a.price_min));
      const maxPrice = Math.max(...filtered.map((a) => a.price_max));
      const avgJeonseRatio = rented.length ? Math.round(rented.reduce((s, a) => s + (a.rent_min / a.price_min) * 100, 0) / rented.length) : 0;
      // 지역 분포 최다 지역
      const regionCount: Record<string, number> = {};
      filtered.forEach((a) => {
        const key = a.region.split(" ").slice(0, 2).join(" ");
        regionCount[key] = (regionCount[key] || 0) + 1;
      });
      const topRegion = Object.entries(regionCount).sort((a, b) => b[1] - a[1])[0]?.[0] || "";
      const known = filtered.filter((a) => a.household_count > 0);
      const avgHousehold = known.length ? Math.round(known.reduce((s, a) => s + a.household_count, 0) / known.length) : 0;

      setSearchResultStats({ count: total, avgPrice, avgRent, minPrice, maxPrice, avgJeonseRatio, topRegion, avgHousehold });
      setLastSearchLabel(keyword.trim() || tag || "전체");
    } else {
      setSearchResultStats(null);
    }

    setLoading(false);
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setIsMapDriven(false);
    fetchApartments(searchQuery, selectedTag);
    scrollToResults();
  };

  const handleTagClick = (tagQuery: string) => {
    isMapDrivenRef.current = false;
    setIsMapDriven(false);
    setSelectedTag(tagQuery);
    fetchApartments(searchQuery, tagQuery);
    scrollToResults();
  };

  const formatPrice = (price: number) => {
    const uk = Math.floor(price / 10000);
    const cheon = price % 10000;
    if (uk > 0 && cheon > 0) return `${uk}억 ${cheon.toLocaleString()}만`;
    if (uk > 0) return `${(price / 10000).toFixed(1)}억원`;
    return `${price.toLocaleString()}만원`;
  };

  const formatPriceRange = (min: number, max: number) => {
    if (!min && !max) return "시세 확인중";
    const minVal = min || max;
    const maxVal = max || min;

    const formatSingle = (val: number) => {
      const uk = val / 10000;
      if (uk >= 1) {
        return `${uk.toFixed(1)}억`;
      }
      return `${Math.round(val).toLocaleString()}만`;
    };

    if (minVal === maxVal) {
      return formatSingle(minVal);
    }

    const minUk = minVal / 10000;
    const maxUk = maxVal / 10000;

    if (minUk >= 1) {
      // 억 단위 범위: '33.8억 ~ 34.5억' 형태로 간결하고 정돈되게 표시 (모바일 줄바꿈 원천 방지)
      const minStr = `${minUk.toFixed(1)}억`;
      const maxStr = `${maxUk.toFixed(1)}억`;
      return `${minStr} ~ ${maxStr}`;
    }

    return `${Math.round(minVal).toLocaleString()}만 ~ ${Math.round(maxVal).toLocaleString()}만`;
  };

  return (
    <div className="flex flex-col h-[calc(100dvh-4rem)] md:h-[100dvh] overflow-hidden bg-surface-50 text-surface-900 font-sans">
      {/* Header */}
      <header
        className={`fixed top-0 left-0 right-0 z-50 transition-colors duration-200 ${
          scrolled ? "bg-white shadow-lg shadow-brand-500/5" : "bg-white border-b border-slate-200"
        }`}
        style={{ paddingTop: "var(--safe-top)" }}
      >
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between gap-2 h-14 sm:h-16">
            <a href="/" className="flex items-center gap-1.5 sm:gap-2 group shrink-0">
              <div className="w-7 h-7 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-br from-brand-500 to-brand-600 flex items-center justify-center shadow-lg shadow-brand-500/25 group-hover:shadow-brand-500/40 transition-shadow shrink-0">
                <span className="text-white text-sm sm:text-lg font-bold">F</span>
              </div>
              <span className="text-base sm:text-xl font-bold gradient-text whitespace-nowrap">찾아줘</span>
            </a>

            {/* Desktop nav: 이모티콘 제거 및 whitespace-nowrap 적용으로 줄바꿈 완전 방지 */}
            <nav className="hidden xl:flex items-center gap-0.5">
              {NAV_ITEMS.filter((item) => item.href !== "/inquiries").map((item) => (
                <a
                  key={item.label}
                  href={item.href}
                  className="px-2.5 py-1.5 rounded-xl text-sm font-medium text-gray-700 hover:text-brand-600 hover:bg-brand-50 transition-all duration-200 whitespace-nowrap shrink-0"
                >
                  {item.label}
                </a>
              ))}
            </nav>

            <div className="flex items-center gap-1 sm:gap-2 min-w-0">
              <button type="button" onClick={openWatchlist} title="관심 단지" aria-label="관심 단지" className="hidden h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl text-lg hover:bg-slate-100 xl:flex">
                ❤️
              </button>
              <a href="/inquiries" title="내 문의함" aria-label="내 문의함" className="relative hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl text-lg hover:bg-slate-100 xl:flex">
                📩<InquiryBadge className="absolute -right-1 -top-1" />
              </a>
              {currentUser ? (
                <div className="flex items-center gap-1 sm:gap-2 min-w-0">
                  <button
                    onClick={() => setProfileModalOpen(true)}
                    className="flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-1 sm:py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-[11px] sm:text-xs font-bold text-slate-800 transition-colors cursor-pointer min-w-0"
                    title="마이페이지 / 멤버십 등급 관리"
                  >
                    <span className="shrink-0">
                      {currentUser.role === "premium"
                        ? "⭐"
                        : currentUser.role === "realtor"
                        ? "🏢"
                        : currentUser.role === "business"
                        ? "🏫"
                        : "👤"}
                    </span>
                    <span className="truncate max-w-[68px] sm:max-w-[110px]">{currentUser.name}</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 font-extrabold whitespace-nowrap shrink-0 leading-none">
                      {currentUser.role === "general"
                        ? "일반"
                        : currentUser.role === "premium"
                        ? "PRO"
                        : currentUser.role === "realtor"
                        ? "중개사"
                        : "파트너"}
                    </span>
                    <span className="hidden sm:inline text-[11px] text-slate-400 shrink-0">⚙️</span>
                  </button>

                  {/* 일반 회원일 경우 헤더에 눈에 띄는 빠른 업그레이드 버튼 노출 */}
                  {currentUser.role === "general" && (
                    <button
                      onClick={() => setProfileModalOpen(true)}
                      className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-500 hover:from-amber-300 hover:to-yellow-400 text-slate-950 font-black text-xs shadow-xs hover:scale-[1.02] active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <span>⭐</span>
                      <span>PRO 업그레이드</span>
                    </button>
                  )}

                  <button
                    onClick={handleLogout}
                    className="text-[11px] sm:text-xs text-slate-400 hover:text-slate-600 px-1.5 sm:px-2 py-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    로그아웃
                  </button>
                </div>
              ) : (
                <>
                  <button
                    onClick={() => openAuth("login")}
                    className="hidden sm:flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold bg-gradient-to-r from-brand-500 to-brand-600 text-white shadow-lg shadow-brand-500/25 hover:shadow-brand-500/40 hover:scale-[1.02] transition-all duration-200 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    시작하기
                  </button>
                </>
              )}
              {/* Mobile hamburger */}
              <button
                className="relative xl:hidden flex items-center justify-center w-8 h-8 sm:w-10 sm:h-10 rounded-xl text-gray-700 hover:text-brand-600 hover:bg-gray-100 transition-colors cursor-pointer shrink-0"
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                aria-label="메뉴 열기"
              >
                {!mobileMenuOpen && <InquiryBadge className="absolute -right-1 -top-1" />}
                {mobileMenuOpen ? (
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                ) : (
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                  </svg>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Mobile slide-down menu */}
        {mobileMenuOpen && (
          <div className="xl:hidden bg-white/97 backdrop-blur-xl border-t border-gray-100 shadow-xl animate-fade-in">
            <div className="px-4 py-3 space-y-1">
              <button
                type="button"
                onClick={() => { setMobileMenuOpen(false); openWatchlist(); }}
                className="flex w-full cursor-pointer items-center gap-3 rounded-2xl px-4 py-3 text-sm font-semibold text-gray-700 transition-all hover:bg-brand-50 hover:text-brand-600 active:bg-brand-100"
              >
                <span className="text-lg">❤️</span>
                <span>관심 단지</span>
                <span className="ml-auto text-gray-300">→</span>
              </button>
              {NAV_ITEMS.map((item) => (
                <a
                  key={item.label}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-3 px-4 py-3 rounded-2xl text-sm font-semibold text-gray-700 hover:text-brand-600 hover:bg-brand-50 active:bg-brand-100 transition-all"
                >
                  <span className="text-lg">{item.icon}</span>
                  <span>{item.label}</span>
                  {item.href === "/inquiries" && <InquiryBadge />}
                  <span className="ml-auto text-gray-300">→</span>
                </a>
              ))}
              <div className="pt-2 pb-1 flex flex-col gap-2">
                {currentUser ? (
                  <>
                    <button
                      onClick={() => {
                        setProfileModalOpen(true);
                        setMobileMenuOpen(false);
                      }}
                      className="w-full py-2.5 rounded-2xl text-xs font-bold text-indigo-700 border border-indigo-200 bg-indigo-50 cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      <span>⚙️ 마이페이지 / 멤버십 등급 변경</span>
                    </button>
                    <button
                      onClick={handleLogout}
                      className="w-full py-2 rounded-2xl text-xs font-semibold text-rose-600 border border-rose-200 bg-rose-50 cursor-pointer"
                    >
                      로그아웃 ({currentUser.name})
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      onClick={() => openAuth("login")}
                      className="w-full py-2.5 rounded-2xl text-sm font-semibold text-white bg-gradient-to-r from-brand-500 to-brand-600 shadow-sm cursor-pointer"
                    >
                      시작하기
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </header>

      {/* 홈: 네이버부동산 방식 — 지도가 화면 전체, 왼쪽에 정보 패널 (검색하면 같은 패널에 결과) */}
      <div
        id="map-section"
        className="relative flex-1 min-h-0 flex pt-[calc(var(--safe-top,0px)+3.5rem)] sm:pt-[calc(var(--safe-top,0px)+4rem)]"
      >
        <h1 className="sr-only">찾아줘 — 내가 찾는 부동산 정보, 실거래·재개발·청약을 한눈에</h1>
        <aside
          className={`${mobileView === "map" ? "hidden md:flex" : "flex"} ${panelOpen ? "md:w-[380px] lg:w-[400px]" : "md:w-0 md:border-r-0"} w-full shrink-0 flex-col overflow-hidden bg-white md:border-r border-slate-200 z-20`}
        >
          <div className="shrink-0 border-b border-slate-100 p-3">
            {/* Search Input Form */}
            <form onSubmit={handleSearch} className="w-full">
              <div className="search-glow relative flex items-center bg-white rounded-2xl border border-gray-200 shadow-sm p-1">
                <div className="pl-3 text-gray-400 shrink-0">
                  <svg className="w-4 h-4 sm:w-5 sm:h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                  </svg>
                </div>
                <ApartmentAutocompleteInput
                  value={searchQuery}
                  onChange={setSearchQuery}
                  placeholder="예: 잠실역 아파트, 향남 롯데캐슬 분양, 재개발..."
                  className="flex-1 px-3 sm:px-4 py-2 text-base bg-transparent outline-none placeholder:text-gray-400 text-surface-900 min-w-0"
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="shrink-0 px-4 sm:px-5 py-2 rounded-xl font-semibold text-white bg-gradient-to-r from-brand-500 to-brand-600 hover:from-brand-600 hover:to-brand-700 shadow-lg shadow-brand-500/25 hover:scale-[1.02] active:scale-[0.98] transition-all cursor-pointer flex items-center justify-center gap-1.5 sm:gap-2 min-w-[72px] sm:min-w-[90px] disabled:opacity-80"
                >
                  {loading ? (
                    <>
                      <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      <span className="text-xs sm:text-sm">검색중</span>
                    </>
                  ) : (
                    <span className="text-sm sm:text-base">찾아줘</span>
                  )}
                </button>
              </div>
            </form>
          </div>
          <div id="home-panel-scroll" className="flex-1 overflow-y-auto overscroll-contain px-4 pt-4 pb-28 md:pb-6 space-y-5">
            {unifiedResults || !isMapDriven || searchResultStats ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setUnifiedResults(null);
                    setSearchQuery("");
                    setSelectedTag("");
                    setIsMapDriven(true);
                    isMapDrivenRef.current = true;
                    setApartments(viewportAptsRef.current);
                    setSearchResultStats(null);
                  }}
                  className="text-xs font-bold text-slate-500 hover:text-slate-800"
                >
                  ← 부동산 홈으로
                </button>
                {unifiedResults && (
                  <div id="unified-results-section">
                    <UnifiedSearchResultsView
                      results={unifiedResults}
                      onSearch={(nextQuery) => {
                        setSearchQuery(nextQuery);
                        void fetchApartments(nextQuery, selectedTag);
                      }}
                      onResetSearch={() => {
                        setUnifiedResults(null);
                        setSearchQuery("");
                        setIsMapDriven(true);
                        isMapDrivenRef.current = true;
                        setApartments(viewportAptsRef.current);
                        setSearchResultStats(null);
                      }}
                    />
                  </div>
                )}
                {searchResultStats && !unifiedResults && (
                  <div className="animate-[fadeIn_0.4s_ease]">
                    <div className="glass rounded-2xl shadow-xl shadow-gray-200/30 p-4 bg-white/80 backdrop-blur-md border border-white">
                      {/* 헤더 */}
                      <div className="flex items-center gap-2 mb-4">
                        <span className="text-sm font-bold text-brand-600 bg-brand-50 border border-brand-200 px-3 py-0.5 rounded-full">
                          📊 &quot;{lastSearchLabel}&quot; 검색 결과 요약
                        </span>
                        <span className="text-xs text-gray-400 font-medium">총 {searchResultStats.count.toLocaleString()}개 단지 기준</span>
                      </div>
                      {/* 통계 그리드 */}
                      <div className="grid grid-cols-2 gap-2">
                        <div className="bg-rose-50 rounded-xl p-3.5 border border-rose-100">
                          <div className="text-[11px] font-semibold text-rose-400 mb-1">🏢 해당 단지 수</div>
                          <div className="text-2xl font-extrabold text-rose-600 tracking-tight">
                            {searchResultStats.count.toLocaleString()}<span className="text-sm font-semibold text-rose-400 ml-1">개</span>
                          </div>
                          <div className="text-[11px] text-rose-400 mt-1">최다 지역: {searchResultStats.topRegion}</div>
                        </div>

                        <div className="bg-brand-50 rounded-xl p-3.5 border border-brand-100">
                          <div className="text-[11px] font-semibold text-brand-400 mb-1">💰 평균 실거래가</div>
                          <div className="text-2xl font-extrabold text-brand-700 tracking-tight">
                            {formatPriceToKorean(searchResultStats.avgPrice)}
                          </div>
                          <div className="text-[11px] text-brand-400 mt-1">
                            최저 {(searchResultStats.minPrice/10000).toFixed(1)}억 ~ 최고 {(searchResultStats.maxPrice/10000).toFixed(1)}억
                          </div>
                        </div>

                        <div className="bg-blue-50 rounded-xl p-3.5 border border-blue-100">
                          <div className="text-[11px] font-semibold text-blue-400 mb-1">🏠 평균 전세가</div>
                          <div className="text-2xl font-extrabold text-blue-700 tracking-tight">
                            {searchResultStats.avgRent ? formatPriceToKorean(searchResultStats.avgRent) : "-"}
                          </div>
                          <div className="text-[11px] text-blue-400 mt-1">{searchResultStats.avgRent ? `전세가율 평균 ${searchResultStats.avgJeonseRatio}%` : "최근 전세 신고 없음"}</div>
                        </div>

                        <div className="bg-emerald-50 rounded-xl p-3.5 border border-emerald-100">
                          <div className="text-[11px] font-semibold text-emerald-500 mb-1">👥 평균 세대수</div>
                          <div className="text-2xl font-extrabold text-emerald-700 tracking-tight">
                            {searchResultStats.avgHousehold.toLocaleString()}<span className="text-sm font-semibold text-emerald-400 ml-1">세대</span>
                          </div>
                          <div className="text-[11px] text-emerald-400 mt-1">단지 규모 평균</div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
                {!isMapDriven && !unifiedResults && (
                  <div id="apt-list">
                    <div className="flex flex-col gap-3 mb-4">
                      <div className="flex items-center gap-3 flex-wrap">
                        <h2 className="text-lg font-bold text-surface-900 tracking-tight flex items-center gap-2">
                          <span>{isMapDriven ? "🗺️" : "🏢"}</span>
                          <span>
                            {isMapDriven
                              ? `${mapRegionSummary} 일대 시세`
                              : searchQuery
                              ? `'${searchQuery}' 검색 결과`
                              : "아파트 단지 목록"}
                          </span>
                        </h2>
                        <span className="text-xs sm:text-sm font-bold text-brand-600 bg-brand-50 border border-brand-200/80 px-3 py-1 rounded-full">
                          총 {apartments.length}개 단지
                        </span>
                      </div>

                      {!isMapDriven && (
                        <div className="flex items-center gap-2 flex-wrap">
                          {searchQuery && (
                            <Link
                              href={`/subscriptions?q=${encodeURIComponent(searchQuery)}`}
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 font-bold text-xs border border-amber-200 transition-all cursor-pointer shadow-sm w-fit"
                            >
                              <span>🏗️</span>
                              <span>&apos;{searchQuery}&apos; 분양·청약 공고 보기 →</span>
                            </Link>
                          )}
                          <button
                            onClick={() => {
                              isMapDrivenRef.current = true;
                              setIsMapDriven(true);
                              setSearchQuery("");
                              setSelectedTag("");
                              setSearchResultStats(null);
                            }}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-xs border border-indigo-200 transition-all cursor-pointer shadow-sm w-fit"
                          >
                            <span>🗺️</span>
                            <span>지도 이동 지역 시세로 다시 보기</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {loading ? (
                      <div className="grid grid-cols-1 gap-3">
                        {[1, 2, 3, 4, 5, 6].map((i) => (
                          <div key={i} className="bg-white rounded-2xl h-72 animate-pulse border border-gray-100" />
                        ))}
                      </div>
                    ) : apartments.length === 0 ? (
                      <div className="bg-white rounded-2xl p-12 text-center border border-gray-200 shadow-sm">
                        <p className="text-gray-500 text-lg font-medium">{searchFailed ? "단지 목록을 불러오지 못했어요. 잠시 뒤 다시 검색해 주세요." : "검색 조건에 맞는 아파트가 없습니다."}</p>
                        <button
                          onClick={() => {
                            setSearchQuery("");
                            setSelectedTag("");
                            isMapDrivenRef.current = true;
                            setIsMapDriven(true);
                            setSearchResultStats(null);
                            setApartments(viewportAptsRef.current);
                          }}
                          className="mt-4 px-4 py-2 bg-brand-50 text-brand-600 font-semibold rounded-xl text-sm cursor-pointer"
                        >
                          지도로 돌아가기
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="grid grid-cols-1 gap-3">
                          {visibleApartments.map((apt) => (
                            <ApartmentListingCard
                              key={apt.id}
                              apt={apt}
                              price={cardPrices[apt.id]}
                              loadingPrices={cardPricesLoading}
                              priceError={cardPricesError}
                            />
                          ))}
                        </div>

                        {apartments.length > visibleCount && (
                          <div className="mt-10 text-center">
                            <button
                              onClick={() => setVisibleCount((prev) => prev + 24)}
                              className="inline-flex items-center gap-2 px-8 py-3.5 bg-white border-2 border-brand-500 text-brand-600 hover:bg-brand-50 hover:border-brand-600 font-bold rounded-2xl shadow-sm transition-all text-sm cursor-pointer"
                            >
                              <span>단지 더보기 (+24개)</span>
                              <span className="text-xs text-gray-400">
                                ({Math.min(visibleCount, apartments.length)} / {apartments.length.toLocaleString()})
                              </span>
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
              </>
            ) : (
              <HomeSidePanel />
            )}
            <SiteFooter compact />
          </div>
        </aside>

        {/* PC: 왼쪽 패널 접기/펼치기 (패널 오른쪽 끝, 접으면 화면 왼쪽 끝) */}
        <button
          type="button"
          onClick={() => setPanelOpen((v) => !v)}
          className={`hidden md:flex absolute top-1/2 z-30 -translate-y-1/2 h-14 w-5 items-center justify-center rounded-r-lg border border-l-0 border-slate-200 bg-white text-slate-400 shadow-sm hover:text-slate-700 ${panelOpen ? "md:left-[380px] lg:left-[400px]" : "left-0"}`}
          aria-label={panelOpen ? "왼쪽 패널 접기" : "왼쪽 패널 펼치기"}
        >
          {panelOpen ? "‹" : "›"}
        </button>

        <div className={`${mobileView === "list" ? "hidden md:flex" : "flex"} relative flex-1 min-w-0 flex-col`}>
          {/* 휴대폰 지도 화면: 검색은 패널에 있으므로 누르면 패널로 전환 */}
          <button
            type="button"
            onClick={() => setMobileView("list")}
            className="md:hidden shrink-0 flex items-center gap-2 bg-white border-b border-slate-200 px-3 py-2.5 text-left text-sm text-slate-400"
          >
            <span aria-hidden>🔍</span>
            <span className="truncate">{searchQuery || "아파트·지역·역 이름으로 검색"}</span>
          </button>
          <div className="relative flex-1 min-h-0">
            <AptMap
              fill
              center={mapCenter}
              onVisibleApartmentsChange={handleViewportApartmentsChange}
            />
          </div>
        </div>
      </div>

      {/* 휴대폰: 정보 / 지도 전환 (하단 메뉴 위) */}
      <div className="md:hidden fixed bottom-20 left-1/2 -translate-x-1/2 z-40 bg-slate-900/95 backdrop-blur-md text-white rounded-full shadow-2xl px-5 py-2.5 flex items-center gap-4 text-xs font-bold border border-slate-700/60 whitespace-nowrap">
        <button
          type="button"
          onClick={() => setMobileView("list")}
          className={`flex items-center gap-1.5 transition-colors ${mobileView === "list" ? "text-blue-400 font-extrabold" : "text-slate-400"}`}
        >
          <span>📋</span>
          <span>{unifiedResults || !isMapDriven ? "검색 결과" : "부동산 홈"}</span>
        </button>
        <span className="text-slate-600">|</span>
        <button
          type="button"
          onClick={() => setMobileView("map")}
          className={`flex items-center gap-1.5 transition-colors ${mobileView === "map" ? "text-blue-400 font-extrabold" : "text-slate-400"}`}
        >
          <span>🗺️</span>
          <span>지도 보기</span>
        </button>
      </div>

      {/* 로그인, 회원가입 & 요금제 통합 모달 */}
      <UnifiedAuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        initialMode={authModalMode}
        initialRole={authInitialRole}
        onAuthSuccess={(user) => {
          setCurrentUser(user);
        }}
      />

      {/* 내 정보 & 멤버십 등급 변경(업그레이드) 모달 */}
      {currentUser && (
        <MyProfileModal
          isOpen={profileModalOpen}
          onClose={() => setProfileModalOpen(false)}
          currentUser={currentUser}
          onUserUpdate={(updated) => {
            setCurrentUser(updated);
          }}
          onOpenPricing={() => openAuth("pricing")}
        />
      )}
    </div>
  );
}
