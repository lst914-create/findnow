"use client";

import { useState, useEffect, useMemo, useRef, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
import type { Apartment } from "@/lib/apartments";
import { loadAllApartments } from "@/lib/aptCatalog";
import ApartmentListingCard from "@/components/ApartmentListingCard";
import { useR2MarkerPrices, type R2MarkerPrices } from "@/hooks/useR2MarkerPrices";
import ApartmentAutocompleteInput from "@/components/ApartmentAutocompleteInput";
import SearchInsightPanel from "@/components/SearchInsightPanel";
import type { SearchExplanation } from "@/lib/unifiedSearch";
import { isRentalOnlyApt } from "@/lib/representativePrice";

function getApartmentPriceTier(apt: Apartment, live?: R2MarkerPrices | null): number {
  if (isRentalOnlyApt(apt)) return 2;
  if (live) {
    if ((live.sale?.amount || 0) > 0) return 0;
    if ((live.jeonse?.amount || 0) > 0 || (live.wolse?.amount || 0) > 0) return 1;
    return 2;
  }
  if ((apt.price_min || 0) > 0) return 0;
  if ((apt.rent_min || 0) > 0) return 1;
  return 2;
}

// 전국 17개 시·도 및 시·군·구 매핑
const NATIONWIDE_REGIONS: Record<string, { fullName: string; sigungus: string[] }> = {
  "서울": {
    fullName: "서울특별시",
    sigungus: [
      "강남구", "강동구", "강북구", "강서구", "관악구", "광진구", "구로구", "금천구",
      "노원구", "도봉구", "동대문구", "동작구", "마포구", "서대문구", "서초구", "성동구",
      "성북구", "송파구", "양천구", "영등포구", "용산구", "은평구", "종로구", "중구", "중랑구"
    ]
  },
  "경기": {
    fullName: "경기도",
    sigungus: [
      "수원영통구", "수원팔달구", "수원장안구", "수원권선구",
      "성남분당구", "성남수정구", "성남중원구",
      "고양일산동구", "고양일산서구", "고양덕양구",
      "용인수지구", "용인기흥구", "용인처인구",
      "안양동안구", "안양만안구",
      "부천원미구", "부천소사구", "부천오정구",
      "안산단원구", "안산상록구",
      "화성동탄구", "화성병점구", "화성만세구", "화성효행구",
      "남양주시", "평택시", "시흥시", "파주시", "의정부시", "김포시", "광명시",
      "광주시", "군포시", "이천시", "오산시", "하남시", "양주시", "구리시",
      "안성시", "포천시", "의왕시", "여주시", "양평군", "동두천시", "과천시", "가평군", "연천군"
    ]
  },
  "인천": {
    fullName: "인천광역시",
    sigungus: [
      "연수구", "남동구", "부평구", "서해구", "검단구", "미추홀구", "계양구", "중구", "동구", "영종구", "제물포구", "강화군", "옹진군"
    ]
  },
  "부산": {
    fullName: "부산광역시",
    sigungus: [
      "해운대구", "수영구", "동래구", "남구", "연제구", "부산진구", "금정구", "북구",
      "강서구", "사상구", "사하구", "영도구", "중구", "서구", "동구", "기장군"
    ]
  },
  "대구": {
    fullName: "대구광역시",
    sigungus: [
      "수성구", "달서구", "중구", "동구", "서구", "남구", "북구", "달성군", "군위군"
    ]
  },
  "대전": {
    fullName: "대전광역시",
    sigungus: [
      "유성구", "서구", "중구", "동구", "대덕구"
    ]
  },
  "광주": {
    fullName: "광주광역시",
    sigungus: [
      "광산구", "서구", "남구", "북구", "동구"
    ]
  },
  "울산": {
    fullName: "울산광역시",
    sigungus: [
      "남구", "중구", "북구", "동구", "울주군"
    ]
  },
  "세종": {
    fullName: "세종특별자치시",
    sigungus: [
      "세종시 전체"
    ]
  },
  "강원": {
    fullName: "강원특별자치도",
    sigungus: [
      "춘천시", "원주시", "강릉시", "속초시", "동해시", "삼척시", "태백시",
      "홍천군", "횡성군", "영월군", "평창군", "정선군", "철원군", "화천군", "양구군", "인제군", "고성군", "양양군"
    ]
  },
  "충북": {
    fullName: "충청북도",
    sigungus: [
      "청주흥덕구", "청주상당구", "청주청원구", "청주서원구",
      "충주시", "제천시", "보은군", "옥천군", "영동군", "증평군", "진천군", "괴산군", "음성군", "단양군"
    ]
  },
  "충남": {
    fullName: "충청남도",
    sigungus: [
      "천안서북구", "천안동남구", "아산시", "서산시", "당진시", "공주시", "논산시",
      "보령시", "계룡시", "홍성군", "예산군", "부여군", "서천군", "청양군", "태안군", "금산군"
    ]
  },
  "전북": {
    fullName: "전북특별자치도",
    sigungus: [
      "전주완산구", "전주덕진구", "익산시", "군산시", "정읍시", "남원시", "김제시",
      "완주군", "진안군", "무주군", "장수군", "임실군", "순창군", "고창군", "부안군"
    ]
  },
  "전남": {
    fullName: "전라남도",
    sigungus: [
      "순천시", "여수시", "목포시", "나주시", "광양시", "담양군", "곡성군", "구례군",
      "고흥군", "보성군", "화순군", "장흥군", "강진군", "해남군", "영암군", "무안군", "함평군", "영광군", "장성군", "완도군", "진도군", "신안군"
    ]
  },
  "경북": {
    fullName: "경상북도",
    sigungus: [
      "포항남구", "포항북구", "구미시", "경주시", "경산시", "안동시", "김천시", "영주시",
      "영천시", "상주시", "문경시", "의성군", "청송군", "영양군", "영덕군", "청도군", "고령군", "성주군", "칠곡군", "예천군", "봉화군", "울진군", "울릉군"
    ]
  },
  "경남": {
    fullName: "경상남도",
    sigungus: [
      "창원의창구", "창원성산구", "창원마산합포구", "창원마산회원구", "창원진해구",
      "김해시", "양산시", "진주시", "거제시", "통영시", "사천시", "밀양시",
      "함안군", "거창군", "창녕군", "고성군", "하동군", "합천군", "남해군", "산청군", "함양군", "의령군"
    ]
  },
  "제주": {
    fullName: "제주특별자치도",
    sigungus: [
      "제주시", "서귀포시"
    ]
  }
};

// 시·도 및 시군구 대표 중심 좌표 매핑
const REGION_CENTERS: Record<string, { lat: number; lng: number }> = {
  "서울": { lat: 37.5665, lng: 126.9780 },
  "경기": { lat: 37.4138, lng: 127.5183 },
  "인천": { lat: 37.4563, lng: 126.7052 },
  "부산": { lat: 35.1796, lng: 129.0756 },
  "대구": { lat: 35.8714, lng: 128.6014 },
  "대전": { lat: 36.3504, lng: 127.3845 },
  "광주": { lat: 35.1595, lng: 126.8526 },
  "울산": { lat: 35.5384, lng: 129.3114 },
  "세종": { lat: 36.4800, lng: 127.2890 },
  "강원": { lat: 37.8228, lng: 128.1555 },
  "충북": { lat: 36.6357, lng: 127.4917 },
  "충남": { lat: 36.6588, lng: 126.6728 },
  "전북": { lat: 35.8202, lng: 127.1088 },
  "전남": { lat: 34.8161, lng: 126.4629 },
  "경북": { lat: 36.5760, lng: 128.5056 },
  "경남": { lat: 35.2383, lng: 128.6924 },
  "제주": { lat: 33.4996, lng: 126.5312 },
  "구리시": { lat: 37.5943, lng: 127.1402 },
  "남양주시": { lat: 37.6360, lng: 127.2165 },
  "성남분당구": { lat: 37.3827, lng: 127.1189 },
  "수원영통구": { lat: 37.2596, lng: 127.0465 },
  "용인수지구": { lat: 37.3220, lng: 127.0975 },
  "하남시": { lat: 37.5393, lng: 127.2148 },
  "화성동탄구": { lat: 37.2006, lng: 127.0982 },
  "해운대구": { lat: 35.1631, lng: 129.1636 },
  "수성구": { lat: 35.8580, lng: 128.6306 },
  "유성구": { lat: 36.3623, lng: 127.3563 },
  "광산구": { lat: 35.1395, lng: 126.7938 },
  "연수구": { lat: 37.4098, lng: 126.6783 },
};

const AptMap = dynamic(() => import("@/components/AptMap"), {
  ssr: false,
  loading: () => (
    <div className="h-full min-h-[320px] bg-slate-100 animate-pulse flex items-center justify-center text-slate-400 text-sm">
      지도에서 단지를 누르면 최근 실거래가를 볼 수 있어요
    </div>
  ),
});

function ApartmentSearchContent() {
  const searchParams = useSearchParams();

  // 검색 모드: 'nlp' (자연어 조합 검색 - 2번째 이미지) | 'filter' (조건 설정 - 1번째 이미지)
  const [searchMode, setSearchMode] = useState<"nlp" | "filter">("nlp");

  // 자연어 검색어 State
  const [nlpQuery, setNlpQuery] = useState("");
  const [nlpSummary, setNlpSummary] = useState<string | null>(null);
  const [nlpExplanation, setNlpExplanation] = useState<SearchExplanation | null>(null);

  // 2단계 지역 검색 조건 State (시/도 먼저 -> 시/군/구)
  const [sido, setSido] = useState("전체");
  const [sigungu, setSigungu] = useState("전체");

  // 기타 검색 조건 State
  const [builtYearOption, setBuiltYearOption] = useState("전체");
  const [householdOption, setHouseholdOption] = useState("전체");
  const [pyeongOption, setPyeongOption] = useState("전체");
  const [priceOption, setPriceOption] = useState("전체");
  const [trafficOption, setTrafficOption] = useState("전체");

  // 검색 결과 State
  const [results, setResults] = useState<Apartment[]>([]);
  const viewportAptsRef = useRef<Apartment[]>([]); // 지금 지도에 보이는 단지
  const searchedRef = useRef(false); // 검색 전에는 지도에 보이는 단지를 목록으로 보여 준다
  const [searchFailed, setSearchFailed] = useState(false);
  const [isSearched, setIsSearched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [visibleCount, setVisibleCount] = useState(24);
  const rawVisibleCardApartments = useMemo(
    () => results.slice(0, visibleCount),
    [results, visibleCount]
  );
  const { prices: cardPrices, loading: cardPricesLoading, error: cardPricesError } = useR2MarkerPrices(rawVisibleCardApartments);
  const visibleCardApartments = useMemo(
    () =>
      // 자연어 검색은 거리·일치도 순서와 가격 대안의 위치를 그대로 유지한다.
      nlpExplanation ? rawVisibleCardApartments : [...rawVisibleCardApartments].sort(
        (a, b) =>
          getApartmentPriceTier(a, cardPrices[a.id]) -
          getApartmentPriceTier(b, cardPrices[b.id])
      ),
    [rawVisibleCardApartments, cardPrices, nlpExplanation]
  );
  // 휴대폰에서 목록/지도 중 어느 쪽을 보여 줄지 (PC는 둘 다 나란히)
  const [mobileView, setMobileView] = useState<"map" | "list">("map");
  // 지도 중심 좌표 State
  const [mapCenter, setMapCenter] = useState<{ lat: number; lng: number } | undefined>(undefined);

  // URL 쿼리 파라미터(?q=...) 전달 시 자동 검색 실행
  useEffect(() => {
    const q = searchParams.get("q");
    if (q && q.trim()) {
      setNlpQuery(q.trim());
      setSearchMode("nlp");
      executeNlpSearch(q.trim());
    }
  }, [searchParams]);

  const handleViewportApartments = (apts: Apartment[]) => {
    if (!apts.length) return;
    viewportAptsRef.current = apts;
    if (!searchedRef.current) setResults(apts);
  };

  // 스마트 자연어 조합 검색 실행 함수
  const executeNlpSearch = async (queryText: string) => {
    if (!queryText.trim()) return;
    searchedRef.current = true;
    setSearchFailed(false);
    setLoading(true);
    setVisibleCount(24);

    try {
      const [{ searchApartmentsWithNlp }, everyApt] = await Promise.all([import("@/lib/nlpSearch"), loadAllApartments()]);
      const res = await searchApartmentsWithNlp(queryText.trim(), everyApt);
      setResults(res.apartments);
      setNlpSummary(res.summaryBadge);
      setNlpExplanation(res.explanation);
      setIsSearched(true);

      if (res.targetCenter) {
        setMapCenter(res.targetCenter);
      }
    } catch (err) {
      console.error("NLP Search Error:", err);
      setSearchFailed(true);
      setResults([]);
      setIsSearched(true);
    } finally {
      setLoading(false);
    }
  };

  const handleNlpFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    executeNlpSearch(nlpQuery);
  };

  const triggerQuickSearch = (keyword: string) => {
    setNlpQuery(keyword);
    executeNlpSearch(keyword);
  };

  // 시/도 변경 시 시군구 자동 초기화
  const handleSidoChange = (newSido: string) => {
    setSido(newSido);
    setSigungu("전체");
  };

  // 조건 필터 검색 실행 함수
  const handleFilterSearch = async () => {
    searchedRef.current = true;
    setSearchFailed(false);
    setLoading(true);
    setVisibleCount(24);

    try {
      let filtered = [...(await loadAllApartments())];

      // 1. 전국 2단계 지역 필터 (시/도 + 시/군/구)
      if (sido !== "전체") {
        if (sigungu !== "전체") {
          filtered = filtered.filter(
            (apt) =>
              apt.region.includes(sido) &&
              (apt.region.includes(sigungu) || apt.district.includes(sigungu))
          );
        } else {
          filtered = filtered.filter((apt) => apt.region.includes(sido));
        }
      }

      // 2. 입주년도 필터 (2026년 기준)
      if (builtYearOption !== "전체") {
        if (builtYearOption === "5년 이내") {
          filtered = filtered.filter((apt) => (apt.built_year ?? 0) >= 2021);
        } else if (builtYearOption === "10년 이내") {
          filtered = filtered.filter((apt) => (apt.built_year ?? 0) >= 2016);
        } else if (builtYearOption === "15년 이내") {
          filtered = filtered.filter((apt) => (apt.built_year ?? 0) >= 2011);
        } else if (builtYearOption === "20년 이상") {
          filtered = filtered.filter((apt) => apt.built_year !== null && apt.built_year !== undefined && apt.built_year < 2006);
        }
      }

      // 3. 세대수 필터
      if (householdOption !== "전체") {
        if (householdOption === "500세대 이상") {
          filtered = filtered.filter((apt) => apt.household_count >= 500);
        } else if (householdOption === "1000세대 이상") {
          filtered = filtered.filter((apt) => apt.household_count >= 1000);
        } else if (householdOption === "3000세대 이상") {
          filtered = filtered.filter((apt) => apt.household_count >= 3000);
        }
      }

      // 4. 평형 필터
      if (pyeongOption !== "전체") {
        if (pyeongOption === "20평대") {
          filtered = filtered.filter((apt) => apt.area_pyeong >= 20 && apt.area_pyeong < 30);
        } else if (pyeongOption === "30평대") {
          filtered = filtered.filter((apt) => apt.area_pyeong >= 30 && apt.area_pyeong < 40);
        } else if (pyeongOption === "40평대 이상") {
          filtered = filtered.filter((apt) => apt.area_pyeong >= 40);
        }
      }

      // 5. 가격 필터 (price_min 기준, 만원 단위)
      if (priceOption !== "전체") {
        if (priceOption === "10억 이하") {
          filtered = filtered.filter((apt) => apt.price_min <= 100000);
        } else if (priceOption === "10억~15억") {
          filtered = filtered.filter((apt) => apt.price_min >= 100000 && apt.price_min <= 150000);
        } else if (priceOption === "15억~20억") {
          filtered = filtered.filter((apt) => apt.price_min >= 150000 && apt.price_min <= 200000);
        } else if (priceOption === "20억~30억") {
          filtered = filtered.filter((apt) => apt.price_min >= 200000 && apt.price_min <= 300000);
        } else if (priceOption === "30억 이상") {
          filtered = filtered.filter((apt) => apt.price_min >= 300000);
        }
      }

      // 6. 역세권 필터 (도보 분 기준)
      if (trafficOption !== "전체") {
        if (trafficOption === "초역세권(도보 3분)") {
          filtered = filtered.filter((apt) => (apt.walk_minutes || 99) <= 3);
        } else if (trafficOption === "역세권(도보 5분)") {
          filtered = filtered.filter((apt) => (apt.walk_minutes || 99) <= 5);
        } else if (trafficOption === "일반(도보 10분)") {
          filtered = filtered.filter((apt) => (apt.walk_minutes || 99) <= 10);
        }
      }

      filtered.sort((a, b) => getApartmentPriceTier(a) - getApartmentPriceTier(b));
      setResults(filtered);
      setIsSearched(true);
      setLoading(false);
      setNlpSummary(null);
      setNlpExplanation(null);

      // 지역 중심 좌표 이동
      let newCenter: { lat: number; lng: number } | undefined;
      if (sigungu !== "전체" && REGION_CENTERS[sigungu]) {
        newCenter = REGION_CENTERS[sigungu];
      } else if (sido !== "전체" && REGION_CENTERS[sido]) {
        newCenter = REGION_CENTERS[sido];
      }

      if (!newCenter && filtered.length > 0) {
        const validApts = filtered.filter((a) => a.lat && a.lng);
        if (validApts.length > 0) {
          const sample = validApts.slice(0, Math.min(8, validApts.length));
          const avgLat = sample.reduce((sum, a) => sum + (a.lat ?? 0), 0) / sample.length;
          const avgLng = sample.reduce((sum, a) => sum + (a.lng ?? 0), 0) / sample.length;
          newCenter = { lat: avgLat, lng: avgLng };
        }
      }

      if (newCenter) {
        setMapCenter(newCenter);
      }
    } catch (err) {
      console.error("Filter search error:", err);
      setSearchFailed(true);
      setResults([]);
      setIsSearched(true);
      setLoading(false);
    }
  };

  // 초기화 함수
  const handleReset = () => {
    setNlpQuery("");
    setNlpSummary(null);
    setNlpExplanation(null);
    setSido("전체");
    setSigungu("전체");
    setBuiltYearOption("전체");
    setHouseholdOption("전체");
    setPyeongOption("전체");
    setPriceOption("전체");
    setTrafficOption("전체");
    searchedRef.current = false;
    setSearchFailed(false);
    setResults(viewportAptsRef.current);
    setIsSearched(false);
    setVisibleCount(24);
    setMapCenter(undefined);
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
      const minStr = `${minUk.toFixed(1)}억`;
      const maxStr = `${maxUk.toFixed(1)}억`;
      return `${minStr} ~ ${maxStr}`;
    }

    return `${Math.round(minVal).toLocaleString()}만 ~ ${Math.round(maxVal).toLocaleString()}만`;
  };

  return (
    <div className="flex flex-col h-[calc(100dvh-4rem)] md:h-[100dvh] overflow-hidden bg-slate-50 text-slate-900 font-sans w-full">
      {/* Header — 지도 화면을 넓게 쓰도록 얇은 한 줄 메뉴 */}
      <header className="h-14 md:h-16 shrink-0 z-40 bg-white border-b border-slate-200 shadow-sm w-full">
        <div className="h-full px-3 md:px-5 flex items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-2 group shrink-0">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-br from-brand-500 to-brand-600 flex items-center justify-center shadow-lg shadow-brand-500/25 group-hover:shadow-brand-500/40 transition-shadow">
              <span className="text-white text-base sm:text-lg font-bold">F</span>
            </div>
            <span className="text-lg sm:text-xl font-bold gradient-text">찾아줘</span>
          </Link>

          <nav className="flex items-center gap-3 lg:gap-4 text-xs sm:text-sm font-semibold text-slate-600 min-w-0 overflow-x-auto">
            <Link href="/" className="hover:text-indigo-600 transition-colors whitespace-nowrap">홈</Link>
            <span className="text-indigo-600 font-bold border-b-2 border-indigo-600 pb-0.5 whitespace-nowrap">🏢 아파트 찾기</span>
            <Link href="/redevelopment" className="hover:text-indigo-600 transition-colors whitespace-nowrap hidden md:inline">🔨 재개발</Link>
            <Link href="/redevelopment/recommend" className="hover:text-indigo-600 transition-colors whitespace-nowrap hidden lg:inline">🎯 구역추천</Link>
            <Link href="/subscriptions" className="hover:text-indigo-600 transition-colors whitespace-nowrap hidden md:inline">🏗️ 분양</Link>
            <Link href="/regional" className="hover:text-indigo-600 transition-colors whitespace-nowrap hidden lg:inline">📍 지역정보</Link>
            <Link href="/community" className="hover:text-indigo-600 transition-colors whitespace-nowrap hidden md:inline font-bold">💬 커뮤니티</Link>
            <Link href="/pricing" className="hover:text-indigo-600 transition-colors whitespace-nowrap hidden md:inline font-bold text-amber-600">💎 요금제</Link>
          </nav>
        </div>
      </header>

      {/* 본문 — 왼쪽: 검색·결과 목록 / 오른쪽: 화면을 가득 채우는 지도 (네이버부동산·호갱노노 방식) */}
      <div className="flex-1 flex overflow-hidden relative">
        <aside
          className={`${mobileView === "map" ? "hidden md:flex" : "flex"} w-full md:w-[400px] lg:w-[440px] shrink-0 flex-col bg-white md:border-r border-slate-200 z-20`}
        >
          <div className="flex-1 overflow-y-auto overscroll-contain px-3 sm:px-4 pt-4 pb-28 md:pb-6 space-y-4">
            <div className="space-y-1">
              <h1 className="text-lg font-extrabold tracking-tight text-slate-900">원하는 조건의 아파트 찾기</h1>
              <p className="text-xs text-slate-500 break-keep">전국 24,000여 단지의 실거래가·세대수·연식·학군을 지도와 함께 비교하세요.</p>
            </div>

            {/* 🌟 2가지 검색 방식 선택 탭 바 (스마트 조합 검색 VS 상세 조건 설정) */}
            <div className="flex items-center gap-1.5 sm:gap-2 p-1 sm:p-1.5 bg-slate-200/70 rounded-2xl shadow-inner w-full">
              <button
                type="button"
                onClick={() => setSearchMode("nlp")}
                className={`flex-1 py-2 sm:py-2.5 px-3 sm:px-5 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center justify-center cursor-pointer min-w-0 ${searchMode === "nlp"
                    ? "bg-white text-indigo-700 shadow-md shadow-slate-300 scale-[1.01]"
                    : "text-slate-600 hover:text-slate-900"
                  }`}
              >
                <span className="whitespace-nowrap">스마트 검색</span>
            
              </button>
              <button
                type="button"
                onClick={() => setSearchMode("filter")}
                className={`flex-1 py-2 sm:py-2.5 px-3 sm:px-5 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center justify-center cursor-pointer min-w-0 ${searchMode === "filter"
                    ? "bg-white text-indigo-700 shadow-md shadow-slate-300 scale-[1.01]"
                    : "text-slate-600 hover:text-slate-900"
                  }`}
              >
                <span className="whitespace-nowrap">조건 필터 검색</span>
            
              </button>
            </div>

            {/* ===== 방식 1: 검색어 조합 스마트 입력 UI (두번째 첨부 이미지 스타일) ===== */}
            {searchMode === "nlp" && (
              <div className="bg-gradient-to-br from-indigo-50/80 via-white to-blue-50/60 rounded-3xl border border-indigo-100 shadow-sm p-4 text-center space-y-3 w-full">

                {/* 통합 검색창 */}
                <form onSubmit={handleNlpFormSubmit} className="max-w-2xl mx-auto pt-2 w-full">
                  <div className="relative flex items-center bg-white rounded-2xl border-2 border-indigo-200/90 hover:border-indigo-500 focus-within:border-indigo-600 focus-within:ring-4 focus-within:ring-indigo-100 shadow-md p-1 sm:p-2 transition-all w-full">
                    <div className="pl-2.5 sm:pl-3.5 text-slate-400 shrink-0">
                      <svg className="w-4 h-4 sm:w-5 sm:h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                      </svg>
                    </div>
                    <ApartmentAutocompleteInput
                      value={nlpQuery}
                      onChange={setNlpQuery}
                      placeholder="예: 잠실역 5억대 / 구리 토평동 25평"
                      className="flex-1 min-w-0 px-2 sm:px-4 py-2 sm:py-3 text-xs sm:text-base bg-transparent outline-none text-slate-900 placeholder:text-slate-400 font-medium"
                    />
                    <button
                      type="submit"
                      disabled={loading}
                      className="shrink-0 px-3.5 sm:px-8 py-2 sm:py-3 rounded-xl font-bold text-white bg-blue-600 hover:bg-blue-700 shadow-md shadow-blue-500/30 transition-all cursor-pointer flex items-center justify-center gap-1 disabled:opacity-80 text-xs sm:text-base whitespace-nowrap"
                    >
                      {loading ? (
                        <>
                          <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                          <span>검색중</span>
                        </>
                      ) : (
                        <span>찾아줘</span>
                      )}
                    </button>
                  </div>
                </form>

                {/* 추천 검색어 칩 */}
                <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2 pt-2 max-w-full">
                  <span className="text-xs text-slate-400 font-semibold mr-1 shrink-0">💡 추천 키워드:</span>
                  {[
                    "잠실역 5억대 아파트",
                    "구리 토평동 25평",
                    "마포 30평대 10억 이하",
                    "분당 신축 역세권",
                    "해운대 84 대단지",
                    "송도 6억대"
                  ].map((keyword) => (
                    <button
                      key={keyword}
                      type="button"
                      onClick={() => triggerQuickSearch(keyword)}
                      className="text-[11px] sm:text-xs font-semibold px-2.5 sm:px-3 py-1.5 rounded-full bg-white border border-slate-200 text-slate-700 hover:border-indigo-400 hover:text-indigo-600 hover:bg-indigo-50/60 transition-all shadow-2xs cursor-pointer break-keep"
                    >
                      #{keyword}
                    </button>
                  ))}
                </div>

                {/* 검색 결과 설명: 읽은 조건 · 단계별로 좁힌 결과 · 눈여겨볼 단지 · 다시 찾기 */}
                {nlpExplanation ? (
                  <div className="w-full text-left animate-fadeIn">
                    <SearchInsightPanel explanation={nlpExplanation} onSearch={triggerQuickSearch} />
                  </div>
                ) : nlpSummary && (
                  <div className="inline-flex items-center gap-2 px-4 py-2 bg-indigo-50 border border-indigo-200/80 rounded-2xl text-indigo-900 text-xs sm:text-sm font-semibold shadow-2xs animate-fadeIn max-w-full">
                    <span>🎯</span>
                    <span className="break-keep">{nlpSummary}</span>
                  </div>
                )}
              </div>
            )}

            {/* ===== 방식 2: 상세 조건 설정 UI (첫번째 첨부 이미지 스타일) ===== */}
            {searchMode === "filter" && (
              <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-4 space-y-5">
                <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                  <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                    <span>⚙️</span> 아파트 검색 조건 설정
                  </h2>
                  <button
                    onClick={handleReset}
                    className="text-xs font-semibold text-slate-500 hover:text-indigo-600 flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <span>🔄</span> 필터 초기화
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-6">
                  {/* 1. 지역 선택 (시/도 먼저 -> 시/군/구 2단계) */}
                  <div className="space-y-2 col-span-1 md:col-span-2 lg:col-span-1">
                    <label className="text-xs font-bold text-slate-700 flex items-center justify-between">
                      <span className="flex items-center gap-1.5">
                        <span>📍</span> 지역 선택 (시·도 / 시·군·구)
                      </span>
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={sido}
                        onChange={(e) => handleSidoChange(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-3 py-3 text-xs sm:text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white transition-all cursor-pointer"
                      >
                        <option value="전체">전국 전체</option>
                        {Object.keys(NATIONWIDE_REGIONS).map((s) => (
                          <option key={s} value={s}>
                            {s} ({NATIONWIDE_REGIONS[s].fullName})
                          </option>
                        ))}
                      </select>

                      <select
                        value={sigungu}
                        onChange={(e) => setSigungu(e.target.value)}
                        disabled={sido === "전체"}
                        className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-3 py-3 text-xs sm:text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        <option value="전체">시·군·구 전체</option>
                        {sido !== "전체" &&
                          NATIONWIDE_REGIONS[sido]?.sigungus.map((sg) => (
                            <option key={sg} value={sg}>
                              {sg}
                            </option>
                          ))}
                      </select>
                    </div>
                  </div>

                  {/* 2. 입주년도 (연식) */}
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                      <span>🏗️</span> 입주년도 (연식)
                    </label>
                    <select
                      value={builtYearOption}
                      onChange={(e) => setBuiltYearOption(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3 text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white transition-all cursor-pointer"
                    >
                      <option value="전체">전체 (연식 무관)</option>
                      <option value="5년 이내">✨ 5년 이내 (신축, 2021년~)</option>
                      <option value="10년 이내">🏢 10년 이내 (준신축, 2016년~)</option>
                      <option value="15년 이내">🏡 15년 이내 (2011년~)</option>
                      <option value="20년 이상">🧱 20년 이상 (구축/재건축 대상)</option>
                    </select>
                  </div>

                  {/* 3. 단지 세대수 */}
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                      <span>🏘️</span> 단지 세대수
                    </label>
                    <select
                      value={householdOption}
                      onChange={(e) => setHouseholdOption(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3 text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white transition-all cursor-pointer"
                    >
                      <option value="전체">전체 (세대수 무관)</option>
                      <option value="500세대 이상">500세대 이상 (중대단지)</option>
                      <option value="1000세대 이상">1,000세대 이상 (대단지)</option>
                      <option value="3000세대 이상">3,000세대 이상 (초대형 랜드마크)</option>
                    </select>
                  </div>

                  {/* 4. 전용 평형 */}
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                      <span>📐</span> 전용 평형
                    </label>
                    <select
                      value={pyeongOption}
                      onChange={(e) => setPyeongOption(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3 text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white transition-all cursor-pointer"
                    >
                      <option value="전체">전체 (평형 무관)</option>
                      <option value="20평대">20평대 (전용 59㎡ 내외)</option>
                      <option value="30평대">30평대 (전용 84㎡ 국민평형)</option>
                      <option value="40평대 이상">40평대 이상 (대형 평형)</option>
                    </select>
                  </div>

                  {/* 5. 매매 가격대 */}
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                      <span>💰</span> 매매 가격대
                    </label>
                    <select
                      value={priceOption}
                      onChange={(e) => setPriceOption(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3 text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white transition-all cursor-pointer"
                    >
                      <option value="전체">전체 (가격 무관)</option>
                      <option value="10억 이하">10.0억 이하 (가성비·실속)</option>
                      <option value="10억~15억">10.0억 ~ 15.0억 (중상위)</option>
                      <option value="15억~20억">15.0억 ~ 20.0억 (상위권)</option>
                      <option value="20억~30억">20.0억 ~ 30.0억 (하이엔드)</option>
                      <option value="30억 이상">30.0억 이상 (초고가 랜드마크)</option>
                    </select>
                  </div>

                  {/* 6. 역세권 도보 거리 */}
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                      <span>🚇</span> 역세권 (도보 거리)
                    </label>
                    <select
                      value={trafficOption}
                      onChange={(e) => setTrafficOption(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3 text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white transition-all cursor-pointer"
                    >
                      <option value="전체">전체 (거리 무관)</option>
                      <option value="초역세권(도보 3분)">⚡ 초역세권 (도보 3분 이내)</option>
                      <option value="역세권(도보 5분)">🚶 역세권 (도보 5분 이내)</option>
                      <option value="일반(도보 10분)">🚶‍♂️ 도보 10분 이내</option>
                    </select>
                  </div>
                </div>

                {/* 검색 실행 버튼 */}
                <div className="pt-2">
                  <button
                    onClick={handleFilterSearch}
                    disabled={loading}
                    className="w-full py-4 bg-gradient-to-r from-indigo-600 via-blue-600 to-indigo-700 hover:from-indigo-700 hover:to-blue-800 text-white font-extrabold text-base rounded-2xl shadow-lg shadow-indigo-500/25 hover:shadow-indigo-500/40 hover:scale-[1.005] active:scale-[0.99] transition-all cursor-pointer flex items-center justify-center gap-2"
                  >
                    {loading ? (
                      <>
                        <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                        <span>검색 진행 중...</span>
                      </>
                    ) : (
                      <>
                        <span>🔍</span>
                        <span>조건에 맞는 아파트 검색하기</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* ===== 검색 결과 리스트 ===== */}
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <span>🏢</span> {isSearched ? "검색 결과 단지 목록" : "지도에 보이는 단지"}
                </h2>
                <span className="text-xs font-bold text-indigo-600 bg-indigo-50 px-3 py-1 rounded-full border border-indigo-100">
                  총 {results.length.toLocaleString()}개 단지{isSearched ? " 발견" : ""}
                </span>
              </div>

              {results.length === 0 && (searchFailed || !isSearched) ? (
                <div className="rounded-3xl border border-slate-200 bg-white p-10 text-center text-sm font-bold text-slate-500 shadow-sm">
                  {searchFailed ? "단지 목록을 불러오지 못했어요. 잠시 뒤 다시 검색해 주세요." : "지도에서 단지를 불러오는 중이에요"}
                </div>
              ) : results.length === 0 ? (
                <div className="bg-white rounded-3xl p-12 text-center border border-slate-200 shadow-sm space-y-3">
                  <p className="text-3xl">🔍</p>
                  <p className="text-slate-700 text-base font-bold">선택하신 조건에 해당하는 아파트 단지가 없습니다.</p>
                  <p className="text-slate-400 text-xs">검색 조건을 조금 더 넓히거나 다른 검색어로 찾아보세요.</p>
                  <button
                    onClick={handleReset}
                    className="mt-2 px-5 py-2.5 bg-indigo-600 text-white font-bold rounded-2xl text-xs shadow-md hover:bg-indigo-700 transition-colors cursor-pointer"
                  >
                    필터 조건 전체 초기화
                  </button>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 gap-4">
                    {visibleCardApartments.map((apt) => (
                      <ApartmentListingCard
                        key={apt.id}
                        apt={apt}
                        price={cardPrices[apt.id]}
                        loadingPrices={cardPricesLoading}
                        priceError={cardPricesError}
                      />
                    ))}
                  </div>

                  {/* 더보기 버튼 */}
                  {visibleCount < results.length && (
                    <div className="pt-6 text-center">
                      <button
                        onClick={() => setVisibleCount((prev) => prev + 24)}
                        className="px-8 py-3.5 bg-white border border-slate-200 hover:border-indigo-400 text-slate-700 hover:text-indigo-600 font-bold text-sm rounded-2xl shadow-sm hover:shadow-md transition-all cursor-pointer"
                      >
                        아파트 단지 더보기 ({visibleCount} / {results.length})
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </aside>

        <section className={`${mobileView === "list" ? "hidden md:flex" : "flex"} flex-1 min-w-0 flex-col`}>
          {/* 휴대폰 지도 화면: 지도 위 검색창 (누르면 목록·검색 화면으로) */}
          <button
            type="button"
            onClick={() => setMobileView("list")}
            className="md:hidden shrink-0 m-2 mb-0 flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-left text-sm text-slate-500 shadow-sm"
          >
            <svg className="w-4 h-4 text-slate-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <span className="truncate">{nlpQuery || "지역·단지명·조건으로 검색"}</span>
          </button>
          <div className="flex-1 min-h-0">
            <AptMap fill initialZoom={mapCenter ? 12 : 13} center={mapCenter} onVisibleApartmentsChange={handleViewportApartments} />
          </div>
        </section>
      </div>

      {/* 휴대폰: 목록 / 지도 전환 (하단 메뉴 위) */}
      <div className="md:hidden fixed bottom-20 left-1/2 -translate-x-1/2 z-40 bg-slate-900/95 backdrop-blur-md text-white rounded-full shadow-2xl px-5 py-2.5 flex items-center gap-4 text-xs font-bold border border-slate-700/60 whitespace-nowrap">
        <button
          type="button"
          onClick={() => setMobileView("list")}
          className={`flex items-center gap-1.5 whitespace-nowrap transition-colors ${mobileView === "list" ? "text-blue-400 font-extrabold" : "text-slate-400"}`}
        >
          <span>📋</span>
          <span>목록 {results.length.toLocaleString()}</span>
        </button>
        <span className="text-slate-600">|</span>
        <button
          type="button"
          onClick={() => setMobileView("map")}
          className={`flex items-center gap-1.5 whitespace-nowrap transition-colors ${mobileView === "map" ? "text-blue-400 font-extrabold" : "text-slate-400"}`}
        >
          <span>🗺️</span>
          <span>지도 보기</span>
        </button>
      </div>
    </div>
  );
}

export default function ApartmentSearchPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 flex items-center justify-center">
          {/* 검색 화면은 브라우저에서 그려지므로, 초기 HTML에는 로딩 문구 대신 페이지 소개를 둔다 */}
          <div className="max-w-md space-y-2 px-6 text-center">
            <h1 className="text-xl font-black text-slate-900">아파트 찾기 — 전국 아파트 실거래가 검색</h1>
            <p className="text-sm leading-relaxed text-slate-600">
              지역·역·단지 이름이나 &quot;잠실역 5억대&quot;, &quot;마포 30평대 10억 이하&quot;처럼 조건을 입력하면 전국 아파트의 매매·전세·월세 실거래가와 학군·교통 정보를 함께 비교해 드립니다.
            </p>
          </div>
        </div>
      }
    >
      <ApartmentSearchContent />
    </Suspense>
  );
}
