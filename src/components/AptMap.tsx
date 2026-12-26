"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { APARTMENTS_DATA, Apartment } from "@/lib/apartments";
import { loadKakaoMap } from "@/lib/kakaoMapLoader";
import { normalizeAptName } from "@/lib/normalizeAptName";
import { isRentalOnlyApt } from "@/lib/representativePrice";
import { fetchMarkerPrices, preloadApartmentTransactions, rememberApartmentMarkerPrices } from "@/lib/apartmentTransactionsClient";
import CompareButton from "@/components/compare/CompareButton";
import { setMapCardOpen } from "@/lib/compareFlow";
import { locate, readSavedLocation, shouldAutoLocate } from "@/lib/savedLocation";

function formatPrice(manwon: number): string {
  if (manwon >= 10000) {
    const ukVal = Number((manwon / 10000).toFixed(1));
    return `${ukVal.toFixed(1)}억`;
  }
  return `${manwon.toLocaleString()}만`;
}

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

const NEARBY_CATEGORIES = [
  { code: "SW8", label: "지하철역", icon: "🚇", color: "#2563eb" },
  { code: "SC4", label: "학교", icon: "🏫", color: "#059669" },
  { code: "MT1", label: "대형마트", icon: "🛒", color: "#d97706" },
  { code: "HP8", label: "병원", icon: "🏥", color: "#e11d48" },
  { code: "AT4", label: "명소·공원", icon: "🌳", color: "#0d9488" },
] as const;

export interface AptMarker {
  id: string;
  name: string;
  lat: number;
  lng: number;
  pyeong: number;
  areaSqm?: number;      // 전용면적 (㎡) - 소수점 1자리 정규화
  priceNum: number;      // 만원 단위 (매매)
  rentNum?: number;       // 만원 단위 (전세)
  avgPrice: string;      // 표시용 (예: "30.5억")
  region: string;
  rawRegion?: string;    // 원본 시·군·구 (법정동 코드 매핑용)
  district?: string;     // 읍면동
  jibun?: string;        // 지번 (예: "6235", "1008")
  addressName?: string;  // 전체 지번 주소 (예: "경기 남양주시 다산동 6235")
  isRealPrice?: boolean; // 국토부 실거래 검증 여부
  isRentalOnly?: boolean; // 임대전용 단지 여부 (청년주택, 공공임대 등) - 매매가 불가
  rentalType?: string;   // 임대 유형 (youth_public, public 등)
  builtYear?: number;
  householdCount?: number;
  schoolScore?: number;
  trafficScore?: number;
  liveViewers?: number;

  far?: number;          // 용적률 (%)
  bcr?: number;          // 건폐율 (%)
  jeonseRatio?: number;  // 전세가율 (%)
  gapPrice?: number;     // 갭가격 (만원)
  rentalBizRatio?: number;// 임대사업율 (%)
  monthlyYield?: number; // 월세수익률 (%)
  parkingRatio?: number; // 세대당 주차대수
  parking_ratio?: number; // 세대당 주차대수 (스네이크 케이스 호환)
  parking_total?: number; // 총 주차대수
  dong_count?: number;    // 총 동수
  hallType?: string;     // 현관구조
  heatingType?: string;  // 난방방식
}

interface ArchivedMarkerTrade {
  rightsOnly?: boolean;
  houseType?: string;
  amount: number;
  tradeCount?: number;
  monthlyRent: number;
  areaSqm: number;
  pyeong: number;
  dealDate: string;
  floor: number | null;
}

interface ArchivedMarkerPrice {
  sale: ArchivedMarkerTrade | null;
  jeonse: ArchivedMarkerTrade | null;
  wolse: ArchivedMarkerTrade | null;
}

const MARKER_PRICE_CACHE_KEY = "findnow:r2-marker-prices:v9";
const MARKER_PRICE_CACHE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const MARKER_PRICE_CACHE_FRESH_MS = 60 * 60 * 1000;
const MARKER_PRICE_CACHE_MAX_ENTRIES = 1500;

type StoredMarkerPrice = {
  price: ArchivedMarkerPrice | null;
  savedAt: number;
  complete: boolean;
};

/**
 * 한국 아파트 평형(공급) -> 국토부 표준 전용면적(㎡) 정밀 환산
 * 24~25평형 -> 59㎡, 30평형 -> 74㎡, 33~34평형 -> 84.8~84.9㎡
 */
export function getStandardExclusiveAreaSqm(pyeong: number, existingSqm?: number): number {
  if (existingSqm && existingSqm > 10 && existingSqm < 300) {
    const isGrossAreaMistake = Math.abs(existingSqm - pyeong * 3.3) < 0.5;
    if (!isGrossAreaMistake) {
      return Math.round(existingSqm * 10) / 10;
    }
  }

  const p = Math.round(pyeong);
  if (p <= 18) return Math.round(p * 2.3 * 10) / 10;
  if (p <= 22) return 49.0;
  if (p <= 26) return 59.0;
  if (p <= 31) return 74.0;
  if (p <= 35) return 84.8;
  if (p <= 40) return 101.5;
  if (p <= 45) return 114.5;
  if (p <= 52) return 130.0;
  return Math.round(p * 2.5 * 10) / 10;
}

export const APT_MARKERS: AptMarker[] = APARTMENTS_DATA
  .filter((apt) => Number(apt.lat) !== 0 && Number(apt.lng) !== 0 && Number.isFinite(Number(apt.lat)) && Number.isFinite(Number(apt.lng)))
  .map((apt, idx) => {
  const isRentalOnly = isRentalOnlyApt(apt);
  // 지도 가격은 아래에서 R2의 단지 ID별 검증 거래를 받아야만 채웁니다.
  const priceNum = 0;
  const avgPriceStr = isRentalOnly ? "임대전용" : "가격없음";
  const isReal = false;
  const rentNum = 0;
  const gapPrice = isRentalOnly ? 0 : Math.max(0, priceNum - rentNum);

  return {
    id: apt.id,
    name: apt.name,
    lat: apt.lat ?? 0,
    lng: apt.lng ?? 0,
    pyeong: apt.area_pyeong ?? 33,
    areaSqm: apt.area_sqm ? Math.round(apt.area_sqm * 10) / 10 : getStandardExclusiveAreaSqm(apt.area_pyeong ?? 33),
    priceNum: priceNum,
    rentNum: rentNum,
    avgPrice: avgPriceStr,
    region: `${apt.region} ${apt.district}`,
    rawRegion: apt.region,
    district: apt.district,
    jibun: (apt as any).jibun,
    addressName: (apt as any).jibun ? `${apt.region} ${apt.district} ${(apt as any).jibun}` : undefined,
    isRealPrice: isReal,
    isRentalOnly: isRentalOnly,
    rentalType: (apt as any).rentalType,
    builtYear: apt.built_year ?? undefined,
    householdCount: apt.household_count,
    schoolScore: apt.school_score,
    trafficScore: apt.traffic_score,
    liveViewers: undefined,
    far: apt.far,
    bcr: apt.bcr,
    jeonseRatio: apt.jeonseRatio,
    gapPrice: gapPrice,
    rentalBizRatio: apt.rentalBizRatio,
    monthlyYield: apt.monthlyYield,
    parkingRatio: apt.parkingRatio || (apt as any).parking_ratio || (apt.parking_total && apt.household_count ? Number((apt.parking_total / apt.household_count).toFixed(2)) : undefined),
    parking_ratio: (apt as any).parking_ratio || apt.parkingRatio,
    parking_total: apt.parking_total,
    dong_count: apt.dong_count,
    hallType: apt.hallType,
    heatingType: apt.heatingType,
  };
});

const APT_BY_ID = new Map<string, Apartment>(APARTMENTS_DATA.map((a) => [a.id, a]));

interface AptMapProps {
  highlightId?: string;
  height?: number;
  /** 부모 높이를 가득 채우는 전체 화면 지도 (필터는 상단 띠, 지도는 나머지 전부) */
  fill?: boolean;
  initialZoom?: number;
  center?: { lat: number; lng: number };
  onVisibleApartmentsChange?: (apts: Apartment[], regionSummary?: string) => void;
}

// 14가지 세부 조건 필터 인터페이스
export interface FilterState {
  tradeType: "매매" | "전세" | "월세";
  pyeong: number;         // 0: 전체, 20: 20평대, 30: 30평대, 40: 40평대 이상
  price: number;          // 0: 전체, 100000: 10억이하, 200000: 20억이하, 300000: 30억이하
  household: number;      // 0: 전체, 500세대, 1000세대, 3000세대
  builtYear: number;      // 0: 전체, 5: 5년이내, 10: 10년이내, 15: 15년이내
  far: number;            // 용적률 (%)
  bcr: number;            // 건폐율 (%)
  jeonseRatio: number;    // 전세가율 (%)
  gapPrice: number;       // 갭가격 (만원)
  rentalBizRatio: number; // 임대사업율 (%)
  monthlyYield: number;   // 월세수익률 (x10)
  parking: number;        // 주차공간 (x10)
  hallType: string;       // 전체 | 계단식 | 복도식 | 혼합식
  heatingType: string;    // 전체 | 지역난방 | 개별난방 | 중앙난방
}

const INITIAL_FILTERS: FilterState = {
  tradeType: "매매",
  pyeong: 0,
  price: 0,
  household: 0,
  builtYear: 0,
  far: 0,
  bcr: 0,
  jeonseRatio: 0,
  gapPrice: 0,
  rentalBizRatio: 0,
  monthlyYield: 0,
  parking: 0,
  hallType: "전체",
  heatingType: "전체",
};

export default function AptMap({
  highlightId,
  height,
  fill = false,
  initialZoom = 14,
  center,
  onVisibleApartmentsChange,
}: AptMapProps) {
  const mapRef = useRef<any>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const overlaysRef = useRef<any[]>([]);
  const userOverlayRef = useRef<any>(null);
  const geoResolvedRef = useRef<{ lat: number; lng: number } | null>(null); // geolocation 결과 캐시
  const [isGeoLoading, setIsGeoLoading] = useState(false); // geolocation 로딩 상태
  const markerPriceCacheRef = useRef<Map<string, ArchivedMarkerPrice | null>>(new Map());
  const markerPriceCacheUpdatedAtRef = useRef<Map<string, number>>(new Map());
  const markerPriceCompleteRef = useRef<Set<string>>(new Set());
  const markerPriceRequestsRef = useRef<Set<string>>(new Set());
  const viewportPriceFetchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [livePriceLoaded, setLivePriceLoaded] = useState(false); // 실거래가 로드 완료 트리거
  const [markerCacheReady, setMarkerCacheReady] = useState(false);

  // Previously verified R2 results paint immediately on repeat visits. Expired
  // values remain visible while the fresh R2 response is fetched in the background.
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(MARKER_PRICE_CACHE_KEY);
      if (raw) {
        const entries = JSON.parse(raw) as Record<string, StoredMarkerPrice>;
        const now = Date.now();
        for (const [id, entry] of Object.entries(entries)) {
          if (!entry || !Number.isFinite(entry.savedAt) || now - entry.savedAt > MARKER_PRICE_CACHE_MAX_AGE_MS) continue;
          markerPriceCacheRef.current.set(id, entry.price || null);
          markerPriceCacheUpdatedAtRef.current.set(id, entry.savedAt);
          if (entry.complete && now - entry.savedAt < MARKER_PRICE_CACHE_FRESH_MS) {
            markerPriceCompleteRef.current.add(id);
          }
        }
      }
    } catch (error) {
      console.warn("[AptMap] Local R2 marker cache could not be loaded:", error);
    }
    setMarkerCacheReady(true);
    setLivePriceLoaded((value) => !value);
  }, []);

  const [userPos, setUserPos] = useState<{ lat: number; lng: number } | null>(null);
  const [selectedApt, setSelectedApt] = useState<AptMarker | null>(null);
  const [cardPriceFailedId, setCardPriceFailedId] = useState("");
  const [realtimeTx, setRealtimeTx] = useState<{
    avgPriceStr: string;
    latestPriceStr: string;
    latestDateStr: string;
    dealCount: number;
    jeonsePriceStr: string;
    gapPriceStr: string;
    jeonseRatio: number | null;
    monthlyRentStr?: string;
    monthlyDepositStr?: string;
    isLoading: boolean;
    isRealConnected: boolean;
  } | null>(null);

  // K-apt 단지 정보(세대수, 준공연도) 캐시 및 상태
  const kaptInfoCacheRef = useRef<Map<string, { householdCount?: number; builtYear?: number }>>(new Map());
  const [kaptInfo, setKaptInfo] = useState<{ householdCount?: number; builtYear?: number } | null>(null);

  const [isMapReady, setIsMapReady] = useState(false);
  const [activeTab, setActiveTab] = useState<"지도" | "주변" | "거리" | "분석">("지도");
  const [mapType, setMapType] = useState<"ROADMAP" | "HYBRID">("ROADMAP");
  const [currentRegion, setCurrentRegion] = useState<string>("수도권 주요 단지");
  const [visibleCount, setVisibleCount] = useState<number>(0);
  const [viewportSummaryApts, setViewportSummaryApts] = useState<AptMarker[]>([]);

  // 주변 인프라 탐색 상태
  const [nearbyCat, setNearbyCat] = useState<string>("SW8");
  const [nearbyPlaces, setNearbyPlaces] = useState<
    Array<{ id: string; name: string; distance: number; lat: number; lng: number; address: string }>
  >([]);
  const [nearbyLoading, setNearbyLoading] = useState(false);
  const nearbyOverlaysRef = useRef<any[]>([]);

  // 거리 측정 상태
  const [measurePoints, setMeasurePoints] = useState<Array<{ lat: number; lng: number }>>([]);
  const measureOverlaysRef = useRef<{ polyline: any | null; dots: any[] }>({
    polyline: null,
    dots: [],
  });

  // 단지 카드가 열려 있는 동안 하단 비교 바를 숨긴다. 가격을 아직 못 받은 핀을 눌렀으면 그 단지만 먼저 받는다.
  useEffect(() => {
    setMapCardOpen(Boolean(selectedApt));
    if (!selectedApt || markerPriceCacheRef.current.has(selectedApt.id)) return;
    let alive = true;
    const { id, areaSqm, rawRegion } = selectedApt;
    fetchMarkerPrices([{ id, areaSqm, region: rawRegion }])
      .then(({ prices }) => {
        if (!markerPriceCacheRef.current.has(id)) markerPriceCacheRef.current.set(id, (prices[id] as ArchivedMarkerPrice | null) ?? null);
        if (alive) setLivePriceLoaded((value) => !value);
      })
      .catch(() => { if (alive) setCardPriceFailedId(id); });
    return () => { alive = false; };
  }, [selectedApt]);
  useEffect(() => () => { setMapCardOpen(false); }, []);

  // 선택 단지 정보는 마커 가격 캐시(R2 결과)와 동일한 값을 사용합니다.
  useEffect(() => {
    if (!selectedApt) {
      setRealtimeTx(null);
      setKaptInfo(null);
      return;
    }

    setKaptInfo({
      householdCount: selectedApt.householdCount,
      builtYear: selectedApt.builtYear,
    });

    // [단일 출처 원칙] 매매·전세 모두 R2의 같은 단지별 실거래에서 가져옵니다.
    // 초기 마스터 마커의 gapPrice=0, 기본 전세가율 56%는 실거래값으로 취급하지 않습니다.
    const archived = markerPriceCacheRef.current.get(selectedApt.id);
    const resolvedPriceNum = archived?.sale?.amount || selectedApt.priceNum || 0;
    const resolvedPriceStr = resolvedPriceNum > 0 ? formatPrice(resolvedPriceNum) : selectedApt.avgPrice;
    const resolvedPyeong = archived?.sale?.pyeong || selectedApt.pyeong;
    const jeonseNum = archived?.jeonse?.amount || 0;
    const hasVerifiedSaleAndJeonse = resolvedPriceNum > 0 && jeonseNum > 0;
    const gapNum = hasVerifiedSaleAndJeonse ? Math.max(0, resolvedPriceNum - jeonseNum) : 0;
    const jeonseRatio = hasVerifiedSaleAndJeonse ? Math.round((jeonseNum / resolvedPriceNum) * 100) : null;

    setRealtimeTx({
      avgPriceStr: resolvedPriceStr,
      latestPriceStr: resolvedPriceStr,
      latestDateStr: "",
      dealCount: 1,
      jeonsePriceStr: jeonseNum > 0 ? formatPrice(jeonseNum) : "가격없음",
      gapPriceStr: hasVerifiedSaleAndJeonse ? formatPrice(gapNum) : "가격없음",
      jeonseRatio,
      isLoading: false,
      isRealConnected: true,
    });

  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedApt, livePriceLoaded]);

  // 14개 조건 필터 State
  const [filters, setFilters] = useState<FilterState>(INITIAL_FILTERS);
  const [activeFilterKey, setActiveFilterKey] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isFiltersExpanded, setIsFiltersExpanded] = useState<boolean>(false);
  const [isMobile, setIsMobile] = useState<boolean>(false);

  useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth < 640);
    checkMobile();
    window.addEventListener("resize", checkMobile);
    return () => window.removeEventListener("resize", checkMobile);
  }, []);

  // 필터 접힘/펼침 상태에 따른 지도 높이 계산 (접혀있을 때 공간을 지도에 더 넓게 할당)
  const computedHeight = height
    ? (isMobile ? (isFiltersExpanded ? 340 : Math.max(height, 460)) : (isFiltersExpanded ? height : height + 60))
    : (isMobile ? (isFiltersExpanded ? 340 : 480) : (isFiltersExpanded ? 540 : 600));

  // 전체 화면 모드: 창 크기·필터 띠 높이가 바뀌어 지도 영역이 달라지면 카카오맵을 다시 맞춘다
  useEffect(() => {
    if (!fill || !containerRef.current || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => mapRef.current?.relayout());
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, [fill]);

  // 높이 변화나 필터 토글 시 카카오맵 relayout 재계산
  useEffect(() => {
    if (mapRef.current) {
      const timer = setTimeout(() => {
        mapRef.current.relayout();
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [isFiltersExpanded, computedHeight]);

  // 필터 초기화
  const handleResetFilters = () => {
    setFilters(INITIAL_FILTERS);
    setActiveFilterKey(null);
  };

  const withArchivedMarkerPrice = (apt: AptMarker): AptMarker => {
    const archived = markerPriceCacheRef.current.get(apt.id);
    const activeTrade = filters.tradeType === "매매"
      ? archived?.sale
      : filters.tradeType === "전세"
        ? archived?.jeonse
        : archived?.wolse;
    const amount = activeTrade?.amount || 0;
    const saleAmount = archived?.sale?.rightsOnly ? 0 : archived?.sale?.amount || 0;
    const jeonseAmount = archived?.jeonse?.amount || 0;
    return {
      ...apt,
      isRentalOnly: apt.isRentalOnly && !archived?.sale?.amount,
      priceNum: amount,
      rentNum: filters.tradeType === "매매"
        ? (archived?.jeonse?.amount || archived?.wolse?.amount || 0)
        : amount,
      avgPrice: amount > 0 ? formatPrice(amount) : (apt.isRentalOnly ? "임대전용" : "가격없음"),
      pyeong: activeTrade?.pyeong || apt.pyeong,
      areaSqm: activeTrade?.areaSqm || apt.areaSqm,
      isRealPrice: amount > 0,
      gapPrice: saleAmount > 0 && jeonseAmount > 0 ? Math.max(0, saleAmount - jeonseAmount) : undefined,
      jeonseRatio: saleAmount > 0 && jeonseAmount > 0 ? Math.round((jeonseAmount / saleAmount) * 100) : undefined,
    };
  };

  // 조건 필터링 함수
  const filterMarkers = (aptList: AptMarker[]) => {
    return aptList.map(withArchivedMarkerPrice).filter((apt) => {
      // 0. 비아파트(오피스텔 단독/상가아파트) 및 테스트/더미 단지 원천 배제
      const aptName = apt.name || "";
      if (
        aptName.includes("오피스텔") ||
        aptName.includes("상가아파트") ||
        aptName.includes("테스") ||
        aptName.includes("테슽") ||
        aptName.includes("더미") ||
        aptName.includes("sample")
      ) {
        // 단, '더미캘란/더미켈란' 같은 정상 실존 명칭은 예외 처리
        if (!aptName.includes("더미캘란") && !aptName.includes("더미켈란")) {
          return false;
        }
      }

      // 1. 평형
      if (filters.pyeong > 0) {
        if (filters.pyeong === 20 && (apt.pyeong < 20 || apt.pyeong >= 30)) return false;
        if (filters.pyeong === 30 && (apt.pyeong < 30 || apt.pyeong >= 40)) return false;
        if (filters.pyeong === 40 && apt.pyeong < 40) return false;
      }
      // 2. 가격 (필터 설정 시 시세 미확인 단지 제외)
      if (filters.price > 0) {
        if (apt.priceNum <= 0 || apt.priceNum > filters.price) return false;
      }
      // 3. 세대수
      if (filters.household > 0 && apt.householdCount) {
        if (apt.householdCount < filters.household) return false;
      }
      // 4. 입주년차
      if (filters.builtYear > 0 && apt.builtYear) {
        const age = 2026 - apt.builtYear;
        if (age > filters.builtYear) return false;
      }
      // 5. 용적률
      if (filters.far > 0 && apt.far) {
        if (apt.far > filters.far) return false;
      }
      // 6. 건폐율
      if (filters.bcr > 0 && apt.bcr) {
        if (apt.bcr > filters.bcr) return false;
      }
      // 7. 전세가율
      if (filters.jeonseRatio > 0 && apt.jeonseRatio) {
        if (apt.jeonseRatio < filters.jeonseRatio) return false;
      }
      // 8. 갭가격
      if (filters.gapPrice > 0) {
        if (typeof apt.gapPrice !== "number" || apt.gapPrice > filters.gapPrice) return false;
      }
      // 9. 임대사업율
      if (filters.rentalBizRatio > 0 && apt.rentalBizRatio) {
        if (apt.rentalBizRatio < filters.rentalBizRatio) return false;
      }
      // 10. 월세수익률
      if (filters.monthlyYield > 0 && apt.monthlyYield) {
        if (apt.monthlyYield < filters.monthlyYield / 10) return false;
      }
      // 11. 주차공간
      if (filters.parking > 0 && apt.parkingRatio) {
        if (apt.parkingRatio < filters.parking / 10) return false;
      }
      // 12. 현관구조
      if (filters.hallType !== "전체" && apt.hallType) {
        if (apt.hallType !== filters.hallType) return false;
      }
      // 13. 난방방식
      if (filters.heatingType !== "전체" && apt.heatingType) {
        if (apt.heatingType !== filters.heatingType) return false;
      }

      // R2 확인이 끝난 뒤 거래가 없는 단지는 일반 줌에서 숨깁니다.
      const currentLevel = mapRef.current?.getLevel() ?? 4;
      const archivedPrice = markerPriceCacheRef.current.get(apt.id);
      const activePrice = filters.tradeType === "매매"
        ? archivedPrice?.sale?.amount || 0
        : filters.tradeType === "전세"
          ? archivedPrice?.jeonse?.amount || 0
          : archivedPrice?.wolse?.amount || 0;
      if (currentLevel >= 4 && markerPriceCompleteRef.current.has(apt.id) && !apt.isRentalOnly && activePrice <= 0) {
        return false;
      }

      return true;
    });
  };

  /* ── 뷰포트 실거래가 fetch 함수 (법정동 코드 → RTMS API) ────────── */
  const fetchViewportLivePrices = useRef<(apts: AptMarker[]) => void>(
    () => {}
  );

  useEffect(() => {
    fetchViewportLivePrices.current = async (apts: AptMarker[]) => {
      if (!apts.length) return;
      const unrequested = apts.filter((apt) =>
        !markerPriceCompleteRef.current.has(apt.id) && !markerPriceRequestsRef.current.has(apt.id)
      );
      if (!unrequested.length) return;

      // 현재 화면 중심과 가까운 단지를 먼저 조회하고, 화면 전체를 한 번에 보냅니다.
      const center = mapRef.current?.getCenter();
      const prioritized = center
        ? [...unrequested].sort((a, b) =>
            Math.hypot(a.lat - center.getLat(), a.lng - center.getLng())
            - Math.hypot(b.lat - center.getLat(), b.lng - center.getLng())
          )
        : unrequested;
      const batch = prioritized.slice(0, 180);
      batch.forEach((apt) => markerPriceRequestsRef.current.add(apt.id));
      const applyPrices = (
        data: { prices?: Record<string, ArchivedMarkerPrice | null>; resolvedIds?: string[] },
        complete = false,
      ) => {
        const savedAt = Date.now();
        for (const id of data.resolvedIds || []) {
          markerPriceCacheRef.current.set(id, data.prices?.[id] || null);
          markerPriceCacheUpdatedAtRef.current.set(id, savedAt);
          if (complete) markerPriceCompleteRef.current.add(id);
        }
        if ((data.resolvedIds || []).length) {
          const cachedEntries = [...markerPriceCacheRef.current.entries()]
            .map(([id, price]) => ({
              id,
              price,
              savedAt: markerPriceCacheUpdatedAtRef.current.get(id) || savedAt,
              complete: markerPriceCompleteRef.current.has(id),
            }))
            .filter((entry) => savedAt - entry.savedAt <= MARKER_PRICE_CACHE_MAX_AGE_MS)
            .sort((left, right) => right.savedAt - left.savedAt)
            .slice(0, MARKER_PRICE_CACHE_MAX_ENTRIES);
          try {
            window.localStorage.setItem(
              MARKER_PRICE_CACHE_KEY,
              JSON.stringify(Object.fromEntries(cachedEntries.map(({ id, ...entry }) => [id, entry]))),
            );
          } catch (error) {
            console.warn("[AptMap] Local R2 marker cache could not be saved:", error);
          }
          setLivePriceLoaded((value) => !value);
        }
      };
      try {
        // 지역 묶음(GET·CDN 캐시)으로 먼저 받고, 지역 인덱스에 없는 단지만 POST로 계산한다.
        const historyData = await fetchMarkerPrices(batch.map(({ id, areaSqm, rawRegion }) => ({ id, areaSqm, region: rawRegion })));
        applyPrices(historyData as { prices?: Record<string, ArchivedMarkerPrice | null>; resolvedIds?: string[] }, true);
      } catch (error) {
        console.warn("[AptMap] R2 60-month marker lookup failed:", error);
      } finally {
        batch.forEach((apt) => markerPriceRequestsRef.current.delete(apt.id));
      }
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ── 호갱노노 스타일 마커 HTML 빌더 ─────────────────── */
  const markerHtml = (apt: AptMarker, isHighlight: boolean) => {
    const isMain = isHighlight;

    // 마스터의 정적 시세가 아니라 R2에서 검증된 단지 ID 거래만 표시합니다.
    let priceLabel: string;
    let pyeongLabel: string;
    const isRentalMarker = apt.isRentalOnly === true;
    const archived = markerPriceCacheRef.current.get(apt.id);
    const activeTrade = filters.tradeType === "매매"
      ? archived?.sale
      : filters.tradeType === "전세"
        ? archived?.jeonse
        : archived?.wolse;
    const resolvedAmount = isRentalMarker && filters.tradeType === "매매" ? 0 : activeTrade?.amount || 0;
    if (filters.tradeType === "매매") {
      priceLabel = resolvedAmount > 0 ? formatPrice(resolvedAmount) : "가격없음";
      pyeongLabel = (activeTrade?.pyeong || apt.pyeong) > 0 ? `${activeTrade?.pyeong || apt.pyeong}평` : "";
      if (activeTrade?.rightsOnly) pyeongLabel = "권리 · " + pyeongLabel;
    } else {
      priceLabel = resolvedAmount > 0 ? formatPrice(resolvedAmount) : "가격없음";
      pyeongLabel = (activeTrade?.pyeong || apt.pyeong) > 0 ? `${activeTrade?.pyeong || apt.pyeong}평` : "";
    }
    // 아파트가 아니라 연립다세대로 신고된 거래로 만든 시세임을 표시한다.
    if (activeTrade?.houseType && resolvedAmount > 0) pyeongLabel = `${activeTrade.houseType} · ${pyeongLabel}`;
    const viewers = apt.liveViewers || Math.floor(Math.random() * 80 + 20);

    const isNoPrice = priceLabel === "가격없음";

    // ── 호갱노노 스타일 마커 색상 및 표시 분기 ──────────────────────────────
    // 실거래가 없거나 청년주택/임대전용인 경우: 가격 없이 작은 집 모양 아이콘 마커로 표시
    if ((isNoPrice || isRentalMarker) && !isMain) {
      const circleBg = isRentalMarker
        ? "linear-gradient(135deg, #7c3aed 0%, #5b21b6 100%)"
        : "linear-gradient(135deg, #64748b 0%, #475569 100%)";
      const circleBorder = isRentalMarker ? "#ddd6fe" : "#cbd5e1";
      const tailColor = isRentalMarker ? "#5b21b6" : "#475569";

      return `
        <div title="${apt.name}" style="
          position: relative;
          display: inline-flex;
          flex-direction: column;
          align-items: center;
          cursor: pointer;
          filter: drop-shadow(0 2px 6px rgba(0,0,0,0.28));
          opacity: 0.92;
        ">
          <div style="
            width: 28px;
            height: 28px;
            border-radius: 50%;
            background: ${circleBg};
            border: 2px solid ${circleBorder};
            display: flex;
            align-items: center;
            justify-content: center;
            color: #ffffff;
          ">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
              <path d="M12 3L2 12h3v8h6v-6h2v6h6v-8h3L12 3z"/>
            </svg>
          </div>
          <div style="
            width: 0; height: 0;
            border-left: 4px solid transparent;
            border-right: 4px solid transparent;
            border-top: 5px solid ${tailColor};
            margin-top: -1px;
          "></div>
        </div>
      `;
    }

    // 하이라이트(선택됨): 빨강
    // 임대전용: 보라
    // 실거래 있음: 초록(티얼)
    let bgGradient: string;
    let borderColor: string;
    let glowStyle: string;
    let arrowColor: string;
    let opacityStyle: string = "";

    if (isMain) {
      bgGradient = "linear-gradient(135deg, #e11d48 0%, #be123c 100%)";
      borderColor = "#fecdd3";
      glowStyle = "box-shadow: 0 0 0 4px rgba(225, 29, 72, 0.4);";
      arrowColor = "#be123c";
    } else if (isRentalMarker) {
      // 임대전용: 보라색
      bgGradient = "linear-gradient(135deg, #7c3aed 0%, #5b21b6 100%)";
      borderColor = "#c4b5fd";
      glowStyle = "box-shadow: 0 0 0 3px rgba(124, 58, 237, 0.3);";
      arrowColor = "#5b21b6";
    } else {
      // 실거래 있음: 초록(티얼)
      bgGradient = "linear-gradient(135deg, #0f766e 0%, #0d5f57 100%)";
      borderColor = "#5eead4";
      glowStyle = "box-shadow: 0 0 0 3px rgba(20, 184, 166, 0.35);";
      arrowColor = "#0d5f57";
    }

    return `
      <div style="
        position: relative;
        display: inline-flex;
        flex-direction: column;
        align-items: center;
        cursor: pointer;
        filter: drop-shadow(0 4px 10px rgba(0,0,0,0.3));
        ${opacityStyle}
        ${isMain ? "transform: scale(1.12); transform-origin: bottom center; z-index: 999;" : ""}
      ">
        <div style="
          background: ${bgGradient};
          color: #ffffff;
          padding: 6px 11px 5px;
          border-radius: 10px;
          border: 2.5px solid ${borderColor};
          white-space: nowrap;
          font-family: 'Pretendard', sans-serif;
          line-height: 1.15;
          text-align: center;
          min-width: 60px;
          ${glowStyle}
        ">
          ${pyeongLabel ? `
            <div style="font-size: 10px; font-weight: 600; opacity: 0.9;">
              ${pyeongLabel}
            </div>
          ` : ""}
          ${isRentalMarker ? `
            <div style="font-size: ${isMain ? "12px" : "11px"}; font-weight: 800; text-shadow: 0 1px 2px rgba(0,0,0,0.2); line-height: 1.1;">
              임대
            </div>
            <div style="font-size: 9px; font-weight: 700; opacity: 0.9; margin-top: 1px; letter-spacing: -0.3px;">
              전용
            </div>
          ` : `
            <div style="font-size: ${isMain ? "15px" : "13.5px"}; font-weight: 800; text-shadow: 0 1px 2px rgba(0,0,0,0.2);">
              ${priceLabel}
            </div>
          `}
        </div>

        <div style="
          width: 0; height: 0;
          border-left: 7px solid transparent;
          border-right: 7px solid transparent;
          border-top: 8px solid ${arrowColor};
          margin-top: -1px;
        "></div>
      </div>
    `;
  };

  /* ── 카카오 지도 초기화 (geolocation → 지도 순서로 초기화) ──────── */
  useEffect(() => {
    if (typeof window === "undefined" || mapRef.current) return;

    const fallbackCenter = { lat: 37.4950, lng: 127.0550 };
    let isCancelled = false;

    const initMap = (startCenter: { lat: number; lng: number }, isUserLocation: boolean) => {
      loadKakaoMap()
        .then((kakaoMaps) => {
          if (isCancelled || !containerRef.current || mapRef.current) return;

          // 초기 중심: center prop > highlightId 단지 > geolocation/서울 기본
          const initCenter = center
            ? new kakaoMaps.LatLng(center.lat, center.lng)
            : highlightId
              ? new kakaoMaps.LatLng(
                  APT_MARKERS.find((a) => a.id === highlightId)?.lat ?? startCenter.lat,
                  APT_MARKERS.find((a) => a.id === highlightId)?.lng ?? startCenter.lng
                )
              : new kakaoMaps.LatLng(startCenter.lat, startCenter.lng);

          const initLevel = highlightId ? 3 : 4;

          const map = new kakaoMaps.Map(containerRef.current, {
            center: initCenter,
            level: initLevel,
          });

          mapRef.current = map;
          setIsGeoLoading(false);
          setIsMapReady(true);

          if (isUserLocation) {
            setUserPos(startCenter);
          } else if (!center) {
            setUserPos(fallbackCenter);
          }
        })
        .catch((err) => {
          console.error("카카오 지도 초기화 오류:", err);
          setIsGeoLoading(false);
        });
    };

    // [중요 개선: 사용자 이탈 방지] 위치 권한(GPS) 팝업 응답을 기다리지 않고 지도를 서울/수도권 거점으로 즉시 0초 표출!
    // 지난번에 받은 내 위치가 이 기기에 있으면 권한 창 없이 바로 그 위치로 연다
    if (!geoResolvedRef.current && !center && !highlightId) geoResolvedRef.current = readSavedLocation();
    const initialTargetCenter = center || (geoResolvedRef.current ?? fallbackCenter);
    initMap(initialTargetCenter, !!geoResolvedRef.current);

    // 백그라운드 비동기로 내 위치(GPS) 조회 → 지도가 이미 화면(대치동)에 뜬 상태에서 부드럽게 내 위치로 이동(panTo)
    // 접속할 때마다 권한 창을 띄우지 않도록: 이미 '허용'된 브라우저면 조용히 새로 고치고,
    // 저장된 위치가 있거나 최근에 차단했다면 묻지 않는다 (🎯 버튼을 누르면 다시 묻는다)
    if (!center && !highlightId) {
      const hadSaved = Boolean(geoResolvedRef.current);
      void shouldAutoLocate().then((ok) => {
        if (!ok || isCancelled) return;
        if (!hadSaved) setIsGeoLoading(true);
        void locate({ timeout: 5000, maximumAge: 300000 }).then((pos) => {
          if (isCancelled) return;
          setIsGeoLoading(false);
          if (!pos) return;
          geoResolvedRef.current = pos;
          setUserPos(pos);
          if (mapRef.current && window.kakao?.maps) mapRef.current.panTo(new window.kakao.maps.LatLng(pos.lat, pos.lng));
        });
      });
    }

    return () => {
      isCancelled = true;
      if (overlaysRef.current.length > 0) {
        overlaysRef.current.forEach((o) => o.setMap(null));
        overlaysRef.current = [];
      }
      if (userOverlayRef.current) {
        userOverlayRef.current.setMap(null);
        userOverlayRef.current = null;
      }
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ── 화면 영역 이동/줌 시 마커 갱신 ──────────────────────── */
  useEffect(() => {
    if (!markerCacheReady || !isMapReady || !mapRef.current || !window.kakao?.maps) return;

    const kakaoMaps = window.kakao.maps;
    const map = mapRef.current;

    const renderMarkersForViewport = () => {
      if (!map) return;
      const bounds = map.getBounds();
      if (!bounds) return;

      const sw = bounds.getSouthWest();
      const ne = bounds.getNorthEast();
      if (!sw || !ne) return;

      const minLat = sw.getLat();
      const maxLat = ne.getLat();
      const minLng = sw.getLng();
      const maxLng = ne.getLng();

      // 지도 화면 바깥 15% 버퍼 패딩
      const latSpan = maxLat - minLat;
      const lngSpan = maxLng - minLng;
      const pMinLat = minLat - latSpan * 0.15;
      const pMaxLat = maxLat + latSpan * 0.15;
      const pMinLng = minLng - lngSpan * 0.15;
      const pMaxLng = maxLng + lngSpan * 0.15;

      // 1. 현재 화면 바운드 내 아파트 추출 (호갱노노 방식: 100% 검증된 마스터 DB 단지만 표출)
      const allApts = APT_MARKERS;

      const inBounds = allApts.filter(
        (apt) => apt.lat >= pMinLat && apt.lat <= pMaxLat && apt.lng >= pMinLng && apt.lng <= pMaxLng
      );
      fetchViewportLivePrices.current(inBounds);
      const pricedInBounds = inBounds.map(withArchivedMarkerPrice);

      // 지역 요약 (화면 중심에 가장 가까운 단지 기준 또는 중심 좌표 기반)
      let regName = "수도권 주요 단지";
      if (inBounds.length > 0) {
        const centerLat = (minLat + maxLat) / 2;
        const centerLng = (minLng + maxLng) / 2;
        // 중심과 가장 가까운 상위 5개 단지에서 다수 지역 추출 (화면 중심지 정확 반영)
        const sortedByCenter = [...inBounds].sort((a, b) => {
          const distA = Math.hypot(a.lat - centerLat, a.lng - centerLng);
          const distB = Math.hypot(b.lat - centerLat, b.lng - centerLng);
          return distA - distB;
        });
        const nearbyTop = sortedByCenter.slice(0, 7);
        const regCounts: Record<string, number> = {};
        nearbyTop.forEach((a) => {
          regCounts[a.region] = (regCounts[a.region] || 0) + 1;
        });
        const topReg = Object.entries(regCounts).sort((a, b) => b[1] - a[1])[0];
        if (topReg) regName = topReg[0];
      }
      setCurrentRegion(regName);
      setVisibleCount(inBounds.length);
      setViewportSummaryApts(pricedInBounds);

      // 상위 컴포넌트 목록 동기화
      if (onVisibleApartmentsChange) {
        const matchedApts: Apartment[] = pricedInBounds.map((a) => {
          const origin = APT_BY_ID.get(a.id);
          if (origin) {
            return {
              ...origin,
              price_min: a.priceNum,
              price_max: a.priceNum,
              rent_min: a.rentNum ?? 0,
              rent_max: a.rentNum ?? 0,
              avgPrice: a.priceNum,
              isRealPrice: a.isRealPrice ?? origin.isRealPrice,
              is_real_price: a.isRealPrice ?? origin.is_real_price,
              parkingRatio: a.parkingRatio ?? origin.parkingRatio,
              parking_ratio: (a.parking_ratio ?? (origin as any).parking_ratio ?? a.parkingRatio) as any,
              parking_total: a.parking_total ?? origin.parking_total,
              dong_count: a.dong_count ?? origin.dong_count,
            };
          }
          return {
            id: a.id,
            name: a.name,
            region: a.rawRegion || "수도권",
            district: a.district || "",
            price_min: a.priceNum,
            price_max: a.priceNum,
            rent_min: a.rentNum,
            rent_max: a.rentNum,
            area_sqm: a.areaSqm ?? getStandardExclusiveAreaSqm(a.pyeong),
            area_pyeong: a.pyeong,
            built_year: a.builtYear ?? null,
            household_count: a.householdCount ?? 0,
            school_score: a.schoolScore ?? 0,
            traffic_score: a.trafficScore ?? 0,
            nature_score: 0,
            tags: [],
            image_url: "https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?auto=format&fit=crop&w=800&q=80",
            lat: a.lat,
            lng: a.lng,
            description: `${a.region}에 위치한 ${a.name}입니다.`,
            parkingRatio: a.parkingRatio,
            parking_ratio: a.parking_ratio as any,
            parking_total: a.parking_total,
            dong_count: a.dong_count,
          };
        });
        const getListingTier = (apt: Apartment) => {
          if (isRentalOnlyApt(apt)) return 2;
          if ((apt.price_min || 0) > 0) return 0;
          if ((apt.rent_min || 0) > 0) return 1;
          return 2;
        };
        matchedApts.sort((a, b) => getListingTier(a) - getListingTier(b));
        onVisibleApartmentsChange(matchedApts, regName);
      }

      // 2. 필터 적용
      const filtered = filterMarkers(pricedInBounds);

      // 3. 줌 레벨에 따른 클러스터링
      // ─ 줌 아웃: 격자 셀당 실거래가 최고 단지 1개만 표시 (지역 대표)
      // ─ 줌 인 (레벨 4 이하): 화면 내 모든 단지 표시
      const level = map.getLevel();

      let displayMarkers: AptMarker[] = [];

      const clusterByGrid = (gridSize: number) => {
        const cellMap = new Map<string, AptMarker>();
        filtered.forEach((apt) => {
          const cellKey = `${Math.floor(apt.lat / gridSize)},${Math.floor(apt.lng / gridSize)}`;
          const existing = cellMap.get(cellKey);
          if (!existing || apt.priceNum > existing.priceNum) {
            cellMap.set(cellKey, apt);
          }
        });
        return Array.from(cellMap.values());
      };

      if (level >= 9) {
        // ── 레벨 9+ (광역·도 단위, ~50km+): 0.5도(약 55km) 셀당 최고가 1개 ──
        displayMarkers = clusterByGrid(0.5);
      } else if (level === 8) {
        // ── 레벨 8 (광역·시 단위, ~25km): 0.25도(약 28km) 셀당 최고가 1개 ──
        displayMarkers = clusterByGrid(0.25);
      } else if (level === 7) {
        // ── 레벨 7 (구 단위, ~10km): 0.12도(약 13km) 셀당 최고가 1개 ──
        displayMarkers = clusterByGrid(0.12);
      } else if (level === 6) {
        // ── 레벨 6 (동 단위, ~5km): 0.05도(약 5.5km) 셀당 최고가 1개 ──
        displayMarkers = clusterByGrid(0.05);
      } else {
        // ── 레벨 5 이하 (동네/단지 상세): 화면 내 전체 단지 최대 400개 ──
        const maxDisplay = 400;
        if (filtered.length <= maxDisplay) {
          displayMarkers = filtered;
        } else {
          // 지역(동/구 단위)별로 그룹화하여 각 지역의 대표 단지들을 균등하게 추출
          const regionGroups = new Map<string, AptMarker[]>();
          filtered.forEach((apt) => {
            const key = apt.region || "기타";
            if (!regionGroups.has(key)) regionGroups.set(key, []);
            regionGroups.get(key)!.push(apt);
          });
          regionGroups.forEach((list) => list.sort((a, b) => b.priceNum - a.priceNum));

          let round = 0;
          const pickedIds = new Set<string>();
          while (displayMarkers.length < maxDisplay && round < 8) {
            let addedInThisRound = 0;
            for (const [, list] of regionGroups) {
              if (displayMarkers.length >= maxDisplay) break;
              if (round < list.length) {
                const item = list[round];
                if (!pickedIds.has(item.id)) {
                  pickedIds.add(item.id);
                  displayMarkers.push(item);
                  addedInThisRound++;
                }
              }
            }
            if (addedInThisRound === 0) break;
            round++;
          }
          if (displayMarkers.length < maxDisplay) {
            const remaining = filtered
              .filter((a) => !pickedIds.has(a.id))
              .sort((a, b) => b.priceNum - a.priceNum);
            displayMarkers.push(...remaining.slice(0, maxDisplay - displayMarkers.length));
          }
        }
      }

      // highlightId 단지는 항상 포함
      if (highlightId) {
        const hlItem = APT_MARKERS.find((a) => a.id === highlightId);
        if (hlItem && !displayMarkers.some((a) => a.id === highlightId)) {
          displayMarkers = [hlItem, ...displayMarkers];
        }
      }

      // 기존 오버레이 정리
      overlaysRef.current.forEach((o) => o.setMap(null));
      overlaysRef.current = [];

      // 신규 오버레이 추가
      displayMarkers.forEach((apt) => {
        const isHL = apt.id === highlightId;
        const el = document.createElement("div");
        el.className = "apt-price-marker";
        el.innerHTML = markerHtml(apt, isHL);
        el.style.cursor = "pointer";

        el.addEventListener("click", () => {
          const cachedPrice = markerPriceCacheRef.current.get(apt.id);
          if (cachedPrice) rememberApartmentMarkerPrices({ [apt.id]: cachedPrice });
          preloadApartmentTransactions(apt.id, { name: apt.name, region: apt.region, district: apt.district });
          setSelectedApt(apt);
          map.panTo(new kakaoMaps.LatLng(apt.lat, apt.lng));
        });

        const overlay = new kakaoMaps.CustomOverlay({
          position: new kakaoMaps.LatLng(apt.lat, apt.lng),
          content: el,
          yAnchor: 1.0,
          zIndex: isHL ? 999 : (apt.priceNum > 0 ? 10 : 1),
        });

        overlay.setMap(map);
        overlaysRef.current.push(overlay);
      });
    };

    // 초기 실행 및 200ms 후 안정화 재실행
    renderMarkersForViewport();
    const initTimer = setTimeout(renderMarkersForViewport, 200);

    // [사용자 핵심 요구사항] 지연 fetch 및 1초 뒤 깜빡임/가격 변경 현상 완전 제거
    // 이미 DB/마스터에 저장된 실거래가로 0초 즉시 고정 렌더링하며, 불필요한 뷰포트 덮어쓰기 호출 차단
    kakaoMaps.event.addListener(map, "dragend", renderMarkersForViewport);
    kakaoMaps.event.addListener(map, "zoom_changed", renderMarkersForViewport);
    kakaoMaps.event.addListener(map, "idle", renderMarkersForViewport);

    return () => {
      clearTimeout(initTimer);
      kakaoMaps.event.removeListener(map, "dragend", renderMarkersForViewport);
      kakaoMaps.event.removeListener(map, "zoom_changed", renderMarkersForViewport);
      kakaoMaps.event.removeListener(map, "idle", renderMarkersForViewport);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters, isMapReady, highlightId, livePriceLoaded, markerCacheReady]);

  /* ── 지도 타입 전환 (일반 / 위성) ── */
  useEffect(() => {
    if (!isMapReady || !mapRef.current || !window.kakao?.maps) return;
    const kakaoMaps = window.kakao.maps;
    mapRef.current.setMapTypeId(
      mapType === "HYBRID" ? kakaoMaps.MapTypeId.HYBRID : kakaoMaps.MapTypeId.ROADMAP
    );
  }, [isMapReady, mapType]);

  /* ── 주변 인프라(POI) 탐색 ── */
  useEffect(() => {
    const clearNearby = () => {
      nearbyOverlaysRef.current.forEach((ov) => ov.setMap(null));
      nearbyOverlaysRef.current = [];
    };

    if (!isMapReady || !mapRef.current || !window.kakao?.maps?.services || activeTab !== "주변") {
      clearNearby();
      setNearbyPlaces([]);
      return;
    }

    const kakaoMaps = window.kakao.maps;
    const map = mapRef.current;
    const places = new kakaoMaps.services.Places();
    const catMeta = NEARBY_CATEGORIES.find((c) => c.code === nearbyCat) || NEARBY_CATEGORIES[0];

    const searchNearby = () => {
      const centerPos = map.getCenter();
      const centerLat = centerPos.getLat();
      const centerLng = centerPos.getLng();
      setNearbyLoading(true);

      places.categorySearch(
        nearbyCat,
        (data: any[], status: string) => {
          setNearbyLoading(false);
          clearNearby();
          if (status !== kakaoMaps.services.Status.OK || !Array.isArray(data)) {
            setNearbyPlaces([]);
            return;
          }
          const items = data.slice(0, 10).map((place) => {
            const lat = Number(place.y);
            const lng = Number(place.x);
            const distance = Number(place.distance) || haversineMeters(centerLat, centerLng, lat, lng);
            return {
              id: String(place.id),
              name: String(place.place_name || ""),
              distance,
              lat,
              lng,
              address: String(place.road_address_name || place.address_name || ""),
            };
          });
          setNearbyPlaces(items);

          items.forEach((item) => {
            const el = document.createElement("button");
            el.type = "button";
            el.style.cssText = `
              display:inline-flex;align-items:center;gap:4px;
              background:${catMeta.color};color:#fff;
              padding:4px 8px;border-radius:9999px;
              font-size:11px;font-weight:800;white-space:nowrap;
              border:2px solid #fff;box-shadow:0 4px 10px rgba(15,23,42,0.22);
              cursor:pointer;transform:translateY(-4px);
            `;
            el.innerHTML = `<span>${catMeta.icon}</span><span>${item.name}</span>`;
            el.onclick = () => {
              map.panTo(new kakaoMaps.LatLng(item.lat, item.lng));
            };
            const overlay = new kakaoMaps.CustomOverlay({
              position: new kakaoMaps.LatLng(item.lat, item.lng),
              content: el,
              yAnchor: 1,
              zIndex: 25,
            });
            overlay.setMap(map);
            nearbyOverlaysRef.current.push(overlay);
          });
        },
        {
          location: centerPos,
          radius: 1500,
          sort: kakaoMaps.services.SortBy.DISTANCE,
        }
      );
    };

    searchNearby();
    kakaoMaps.event.addListener(map, "dragend", searchNearby);
    return () => {
      kakaoMaps.event.removeListener(map, "dragend", searchNearby);
      clearNearby();
    };
  }, [isMapReady, activeTab, nearbyCat]);

  /* ── 거리 측정 모드 (지도 클릭으로 직선거리·도보시간 계산) ── */
  useEffect(() => {
    const clearMeasure = () => {
      if (measureOverlaysRef.current.polyline) {
        measureOverlaysRef.current.polyline.setMap(null);
        measureOverlaysRef.current.polyline = null;
      }
      measureOverlaysRef.current.dots.forEach((dot) => dot.setMap(null));
      measureOverlaysRef.current.dots = [];
    };

    if (!isMapReady || !mapRef.current || !window.kakao?.maps || activeTab !== "거리") {
      clearMeasure();
      return;
    }

    const kakaoMaps = window.kakao.maps;
    const map = mapRef.current;

    const handleMapClick = (mouseEvent: any) => {
      const latLng = mouseEvent?.latLng;
      if (!latLng) return;
      setMeasurePoints((prev) => [
        ...prev,
        { lat: latLng.getLat(), lng: latLng.getLng() },
      ]);
    };

    kakaoMaps.event.addListener(map, "click", handleMapClick);
    return () => {
      kakaoMaps.event.removeListener(map, "click", handleMapClick);
    };
  }, [isMapReady, activeTab]);

  useEffect(() => {
    const clearMeasure = () => {
      if (measureOverlaysRef.current.polyline) {
        measureOverlaysRef.current.polyline.setMap(null);
        measureOverlaysRef.current.polyline = null;
      }
      measureOverlaysRef.current.dots.forEach((dot) => dot.setMap(null));
      measureOverlaysRef.current.dots = [];
    };

    clearMeasure();
    if (!isMapReady || !mapRef.current || !window.kakao?.maps || activeTab !== "거리" || measurePoints.length === 0) {
      return;
    }

    const kakaoMaps = window.kakao.maps;
    const map = mapRef.current;
    const path = measurePoints.map((pt) => new kakaoMaps.LatLng(pt.lat, pt.lng));

    if (path.length >= 2) {
      const polyline = new kakaoMaps.Polyline({
        path,
        strokeWeight: 4,
        strokeColor: "#4f46e5",
        strokeOpacity: 0.9,
        strokeStyle: "shortdash",
      });
      polyline.setMap(map);
      measureOverlaysRef.current.polyline = polyline;
    }

    measurePoints.forEach((pt, index) => {
      const dot = document.createElement("div");
      dot.style.cssText =
        "width:12px;height:12px;border-radius:9999px;background:#4f46e5;border:2.5px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.3);";
      if (index === measurePoints.length - 1 && measurePoints.length >= 2) {
        let total = 0;
        for (let i = 1; i < measurePoints.length; i++) {
          total += haversineMeters(
            measurePoints[i - 1].lat,
            measurePoints[i - 1].lng,
            measurePoints[i].lat,
            measurePoints[i].lng
          );
        }
        const walkMin = Math.max(1, Math.round(total / 75));
        const label = document.createElement("div");
        label.style.cssText =
          "display:flex;flex-direction:column;align-items:center;gap:4px;";
        const badge = document.createElement("div");
        badge.style.cssText =
          "background:#1e1b4b;color:#fff;padding:4px 9px;border-radius:9999px;font-size:11px;font-weight:800;white-space:nowrap;box-shadow:0 4px 12px rgba(0,0,0,0.25);";
        const distText = total >= 1000 ? `${(total / 1000).toFixed(2)}km` : `${total}m`;
        badge.textContent = `${distText} · 도보 ${walkMin}분`;
        label.appendChild(badge);
        label.appendChild(dot);
        const ov = new kakaoMaps.CustomOverlay({
          position: new kakaoMaps.LatLng(pt.lat, pt.lng),
          content: label,
          yAnchor: 0.9,
          zIndex: 30,
        });
        ov.setMap(map);
        measureOverlaysRef.current.dots.push(ov);
      } else {
        const ov = new kakaoMaps.CustomOverlay({
          position: new kakaoMaps.LatLng(pt.lat, pt.lng),
          content: dot,
          yAnchor: 0.5,
          zIndex: 29,
        });
        ov.setMap(map);
        measureOverlaysRef.current.dots.push(ov);
      }
    });
  }, [isMapReady, activeTab, measurePoints]);

  /* ── 외부 center prop 변경 시 지도 중심 및 줌 레벨 이동 (검색 결과 반영) ── */
  useEffect(() => {
    if (!isMapReady || !mapRef.current || !center || !window.kakao?.maps) return;
    const kakaoMaps = window.kakao.maps;
    const map = mapRef.current;

    const targetPos = new kakaoMaps.LatLng(center.lat, center.lng);
    const curr = map.getCenter();
    const diff =
      Math.abs(curr.getLat() - center.lat) + Math.abs(curr.getLng() - center.lng);

    if (diff > 0.0005) {
      // 검색된 지역/역세권을 한눈에 보기 편하도록 최적 레벨(4~5)로 조정 후 부드럽게 이동
      if (map.getLevel() > 5) {
        map.setLevel(5);
      }
      map.panTo(targetPos);
    }
  }, [center?.lat, center?.lng, isMapReady]);

  /* ── 내 위치 펄스 마커 ────────────────────────────────── */
  useEffect(() => {
    if (!isMapReady || !mapRef.current || !userPos || !window.kakao?.maps) return;
    const kakaoMaps = window.kakao.maps;

    if (userOverlayRef.current) {
      userOverlayRef.current.setMap(null);
    }

    const userEl = document.createElement("div");
    userEl.innerHTML = `
      <div style="position:relative; width:22px; height:22px; cursor:default;">
        <div style="
          position:absolute; inset:-4px;
          background:rgba(239,68,68,0.35);
          border-radius:50%;
          animation: pulse 1.8s infinite;
        "></div>
        <div style="
          position:relative; width:14px; height:14px; margin:4px;
          background:#ef4444; border:2.5px solid #ffffff;
          border-radius:50%; box-shadow:0 2px 6px rgba(0,0,0,0.3);
        "></div>
      </div>
    `;

    const userOverlay = new kakaoMaps.CustomOverlay({
      position: new kakaoMaps.LatLng(userPos.lat, userPos.lng),
      content: userEl,
      xAnchor: 0.5,
      yAnchor: 0.5,
      zIndex: 1000,
    });

    userOverlay.setMap(mapRef.current);
    userOverlayRef.current = userOverlay;
  }, [userPos, isMapReady]);

  // 활성화된 필터 개수 계산
  const activeFilterCount = Object.entries(filters).filter(([k, v]) => {
    if (k === "tradeType") return v !== "매매";
    if (typeof v === "number") return v > 0;
    return v !== "전체";
  }).length;

  // 필터별 라벨 텍스트 생성
  const getFilterLabel = (key: keyof FilterState) => {
    const val = filters[key];
    if (key === "pyeong") return val === 0 ? "평형 ∨" : `${val}평대`;
    if (key === "price" && typeof val === "number") return val === 0 ? "가격 ∨" : `${(val / 10000).toFixed(1)}억 이하`;
    if (key === "household") return val === 0 ? "세대수 ∨" : `${val}세대↑`;
    if (key === "builtYear") return val === 0 ? "입주년차 ∨" : `${val}년 이내`;
    if (key === "far") return val === 0 ? "용적률 ∨" : `${val}% 이하`;
    if (key === "bcr") return val === 0 ? "건폐율 ∨" : `${val}% 이하`;
    if (key === "jeonseRatio") return val === 0 ? "전세가율 ∨" : `${val}% 이상`;
    if (key === "gapPrice" && typeof val === "number") return val === 0 ? "갭가격 ∨" : `${(val / 10000).toFixed(1)}억 이하`;
    if (key === "rentalBizRatio") return val === 0 ? "임대사업율 ∨" : `${val}% 이상`;
    if (key === "monthlyYield" && typeof val === "number") return val === 0 ? "월세수익률 ∨" : `${val / 10}% 이상`;
    if (key === "parking" && typeof val === "number") return val === 0 ? "주차공간 ∨" : `${val / 10}대 이상`;
    if (key === "hallType") return val === "전체" ? "현관구조 ∨" : val;
    if (key === "heatingType") return val === "전체" ? "난방방식 ∨" : val;
    return "필터";
  };

  return (
    <div className={fill ? "flex flex-col h-full select-none" : "space-y-3 select-none"}>
      {/* ── 필터 툴바 ────────────────────────────────────────── */}
      <div className={fill ? "relative z-30 shrink-0 bg-white border-b border-slate-200 px-2.5 py-2 sm:px-3 space-y-2" : "bg-white rounded-3xl shadow-sm border border-slate-200 p-2.5 sm:p-3 space-y-2.5"}>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
            {/* 필터 모달 열기 버튼 */}
            <button
              onClick={() => setIsModalOpen(true)}
              className={`flex items-center justify-center h-9 px-3 rounded-2xl shadow-sm border transition-all cursor-pointer ${
                activeFilterCount > 0
                  ? "bg-indigo-600 text-white border-indigo-700 shadow-indigo-200"
                  : "bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200"
              }`}
              title="상세 필터 모달 열기"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.3} d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4" />
              </svg>
              {activeFilterCount > 0 && (
                <span className="ml-1.5 px-1.5 py-0.2 bg-rose-500 text-white text-[10px] font-black rounded-full">
                  {activeFilterCount}
                </span>
              )}
            </button>

            {/* 초기화 버튼 */}
            {activeFilterCount > 0 && (
              <button
                onClick={handleResetFilters}
                className="flex items-center justify-center w-9 h-9 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 hover:bg-rose-100 transition-all cursor-pointer"
                title="필터 전체 초기화"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                </svg>
              </button>
            )}

            {/* 거래 형태 탭 */}
            <div className="flex bg-slate-100 p-0.5 sm:p-1 rounded-2xl text-xs font-bold border border-slate-200">
              {(["매매", "전세", "월세"] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setFilters({ ...filters, tradeType: t })}
                  className={`px-2.5 sm:px-3 py-1 rounded-xl transition-all cursor-pointer text-xs ${
                    filters.tradeType === t ? "bg-indigo-600 text-white shadow-sm" : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          {/* 조건 필터 접기/펼치기 토글 버튼 */}
          <button
            onClick={() => {
              setIsFiltersExpanded((prev) => !prev);
              if (isFiltersExpanded) setActiveFilterKey(null);
            }}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-2xl text-xs font-bold border transition-all cursor-pointer ml-auto ${
              isFiltersExpanded || activeFilterCount > 0
                ? "bg-indigo-50 text-indigo-700 border-indigo-200 shadow-xs"
                : "bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200"
            }`}
          >
            <svg className="w-3.5 h-3.5 text-indigo-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z" />
            </svg>
            <span>선택항목 {isFiltersExpanded ? "접기 ∧" : "펼치기 ∨"}</span>
            {activeFilterCount > 0 && !isFiltersExpanded && (
              <span className="px-1.5 py-0.2 bg-indigo-600 text-white text-[10px] font-black rounded-full">
                {activeFilterCount}
              </span>
            )}
          </button>
        </div>

        {/* 13개 세부 조건 칩버튼 (펼쳤을 때만 노출) */}
        {isFiltersExpanded && (
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 pt-2 border-t border-slate-100 animate-slide-down">
            {[
              { key: "rentalBizRatio", name: "임대사업율" },
              { key: "jeonseRatio", name: "전세가율" },
              { key: "gapPrice", name: "갭가격" },
              { key: "monthlyYield", name: "월세수익률" },
              { key: "pyeong", name: "평형" },
              { key: "price", name: "가격" },
              { key: "household", name: "세대수" },
              { key: "builtYear", name: "입주년차" },
              { key: "far", name: "용적률" },
              { key: "bcr", name: "건폐율" },
              { key: "parking", name: "주차공간" },
              { key: "hallType", name: "현관구조" },
              { key: "heatingType", name: "난방방식" },
            ].map(({ key }) => {
              const isSelected = activeFilterKey === key;
              const isFilterActive = key === "hallType" || key === "heatingType" 
                ? (filters as any)[key] !== "전체" 
                : (filters as any)[key] > 0;

              return (
                <button
                  key={key}
                  onClick={() => setActiveFilterKey(isSelected ? null : key)}
                  className={`px-3 py-1.5 rounded-2xl text-xs font-bold border transition-all cursor-pointer ${
                    isSelected || isFilterActive
                      ? "bg-indigo-600 text-white border-indigo-700 shadow-md shadow-indigo-200"
                      : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  {getFilterLabel(key as keyof FilterState)}
                </button>
              );
            })}
          </div>
        )}

        {/* 세부 필터 조절 패널 */}
        {activeFilterKey && (
          <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 space-y-3 animate-slide-down">
            <div className="flex justify-between items-center">
              <span className="font-extrabold text-slate-800 text-sm flex items-center gap-1.5">
                <span>⚙️</span>
                <span>
                  {activeFilterKey === "rentalBizRatio" && "임대사업자 비율 설정"}
                  {activeFilterKey === "jeonseRatio" && "전세가율 범위 설정"}
                  {activeFilterKey === "gapPrice" && "갭투자 금액 설정"}
                  {activeFilterKey === "monthlyYield" && "월세 수익률 설정"}
                  {activeFilterKey === "pyeong" && "평형 선택"}
                  {activeFilterKey === "price" && "매매 상한가 설정"}
                  {activeFilterKey === "household" && "최소 세대수 설정"}
                  {activeFilterKey === "builtYear" && "입주년차 (연식) 설정"}
                  {activeFilterKey === "far" && "용적률 제한 설정"}
                  {activeFilterKey === "bcr" && "건폐율 제한 설정"}
                  {activeFilterKey === "parking" && "세대당 주차대수 설정"}
                  {activeFilterKey === "hallType" && "현관 구조 선택"}
                  {activeFilterKey === "heatingType" && "난방 방식 선택"}
                </span>
              </span>

              <div className="flex items-center gap-3">
                <button
                  onClick={() => {
                    if (activeFilterKey === "hallType" || activeFilterKey === "heatingType") {
                      setFilters({ ...filters, [activeFilterKey]: "전체" });
                    } else {
                      setFilters({ ...filters, [activeFilterKey]: 0 });
                    }
                  }}
                  className="text-xs font-bold text-slate-500 hover:text-indigo-600 hover:underline cursor-pointer"
                >
                  초기화
                </button>
                <button
                  onClick={() => setActiveFilterKey(null)}
                  className="px-3 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-600 border border-indigo-200 font-extrabold text-xs rounded-xl flex items-center gap-1 transition-all cursor-pointer"
                >
                  <span>∧</span>
                  <span>접기</span>
                </button>
              </div>
            </div>

            {/* 임대사업율 슬라이더 */}
            {activeFilterKey === "rentalBizRatio" && (
              <div className="space-y-3 py-1">
                <div className="flex justify-between text-xs font-black text-indigo-600">
                  <span>최소 비율</span>
                  <span>{filters.rentalBizRatio === 0 ? "전체 (0% 이상)" : `${filters.rentalBizRatio}% 이상`}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={30}
                  step={5}
                  value={filters.rentalBizRatio}
                  onChange={(e) => setFilters({ ...filters, rentalBizRatio: Number(e.target.value) })}
                  className="w-full h-2.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-indigo-600"
                />
                <div className="flex justify-between text-[11px] text-slate-400 font-bold px-0.5">
                  <span>0%</span>
                  <span>10%</span>
                  <span>20%</span>
                  <span>30%</span>
                </div>
              </div>
            )}

            {/* 전세가율 슬라이더 */}
            {activeFilterKey === "jeonseRatio" && (
              <div className="space-y-3 py-1">
                <div className="flex justify-between text-xs font-black text-indigo-600">
                  <span>최소 전세가율</span>
                  <span>{filters.jeonseRatio === 0 ? "전체 무관" : `${filters.jeonseRatio}% 이상`}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={80}
                  step={10}
                  value={filters.jeonseRatio}
                  onChange={(e) => setFilters({ ...filters, jeonseRatio: Number(e.target.value) })}
                  className="w-full h-2.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-indigo-600"
                />
                <div className="flex justify-between text-[11px] text-slate-400 font-bold px-0.5">
                  <span>0%</span>
                  <span>50%</span>
                  <span>60%</span>
                  <span>70%</span>
                  <span>80%</span>
                </div>
              </div>
            )}

            {/* 갭가격 슬라이더 */}
            {activeFilterKey === "gapPrice" && (
              <div className="space-y-3 py-1">
                <div className="flex justify-between text-xs font-black text-indigo-600">
                  <span>최대 갭금액</span>
                  <span>{filters.gapPrice === 0 ? "전체 무관" : `${(filters.gapPrice / 10000).toFixed(1)}억 이하`}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={150000}
                  step={20000}
                  value={filters.gapPrice}
                  onChange={(e) => setFilters({ ...filters, gapPrice: Number(e.target.value) })}
                  className="w-full h-2.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-indigo-600"
                />
                <div className="flex justify-between text-[11px] text-slate-400 font-bold px-0.5">
                  <span>0.0억</span>
                  <span>4.0억</span>
                  <span>8.0억</span>
                  <span>12.0억</span>
                  <span>15.0억 이상</span>
                </div>
              </div>
            )}

            {/* 월세수익률 슬라이더 */}
            {activeFilterKey === "monthlyYield" && (
              <div className="space-y-3 py-1">
                <div className="flex justify-between text-xs font-black text-indigo-600">
                  <span>최소 수익률</span>
                  <span>{filters.monthlyYield === 0 ? "전체 무관" : `${filters.monthlyYield / 10}% 이상`}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={60}
                  step={5}
                  value={filters.monthlyYield}
                  onChange={(e) => setFilters({ ...filters, monthlyYield: Number(e.target.value) })}
                  className="w-full h-2.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-indigo-600"
                />
                <div className="flex justify-between text-[11px] text-slate-400 font-bold px-0.5">
                  <span>0%</span>
                  <span>2.0%</span>
                  <span>4.0%</span>
                  <span>6.0%</span>
                </div>
              </div>
            )}

            {/* 주차공간 슬라이더 */}
            {activeFilterKey === "parking" && (
              <div className="space-y-3 py-1">
                <div className="flex justify-between text-xs font-black text-indigo-600">
                  <span>세대당 주차대수</span>
                  <span>{filters.parking === 0 ? "전체 무관" : `${filters.parking / 10}대 이상`}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={25}
                  step={2}
                  value={filters.parking}
                  onChange={(e) => setFilters({ ...filters, parking: Number(e.target.value) })}
                  className="w-full h-2.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-indigo-600"
                />
                <div className="flex justify-between text-[11px] text-slate-400 font-bold px-0.5">
                  <span>0대</span>
                  <span>1.0대</span>
                  <span>1.5대</span>
                  <span>2.0대 이상</span>
                </div>
              </div>
            )}

            {/* 평형 옵션 */}
            {activeFilterKey === "pyeong" && (
              <div className="flex gap-2">
                {[
                  { label: "전체", val: 0 },
                  { label: "20평대", val: 20 },
                  { label: "30평대", val: 30 },
                  { label: "40평대 이상", val: 40 },
                ].map((opt) => (
                  <button
                    key={opt.label}
                    onClick={() => setFilters({ ...filters, pyeong: opt.val })}
                    className={`flex-1 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      filters.pyeong === opt.val
                        ? "bg-indigo-600 text-white shadow-sm"
                        : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            {/* 가격 상한가 슬라이더 및 옵션 */}
            {activeFilterKey === "price" && (
              <div className="space-y-3 py-1">
                <div className="flex justify-between text-xs font-black text-indigo-600">
                  <span>최대 매매가</span>
                  <span>{filters.price === 0 ? "전체 (금액 무관)" : `${(filters.price / 10000).toFixed(1)}억 이하`}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={300000}
                  step={10000}
                  value={filters.price}
                  onChange={(e) => setFilters({ ...filters, price: Number(e.target.value) })}
                  className="w-full h-2.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-indigo-600"
                />
                <div className="flex justify-between text-[11px] text-slate-400 font-bold px-0.5">
                  <span>0.0억</span>
                  <span>5.0억</span>
                  <span>10.0억</span>
                  <span>20.0억</span>
                  <span>30.0억</span>
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 pt-1">
                  {[
                    { label: "전체", val: 0 },
                    { label: "5.0억↓", val: 50000 },
                    { label: "10.0억↓", val: 100000 },
                    { label: "15.0억↓", val: 150000 },
                    { label: "20.0억↓", val: 200000 },
                    { label: "30.0억↓", val: 300000 },
                  ].map((opt) => (
                    <button
                      key={opt.label}
                      onClick={() => setFilters({ ...filters, price: opt.val })}
                      className={`py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        filters.price === opt.val
                          ? "bg-indigo-600 text-white shadow-sm"
                          : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* 세대수 옵션 */}
            {activeFilterKey === "household" && (
              <div className="flex gap-2">
                {[
                  { label: "전체", val: 0 },
                  { label: "500세대↑", val: 500 },
                  { label: "1000세대↑", val: 1000 },
                  { label: "3000세대↑", val: 3000 },
                ].map((opt) => (
                  <button
                    key={opt.label}
                    onClick={() => setFilters({ ...filters, household: opt.val })}
                    className={`flex-1 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      filters.household === opt.val
                        ? "bg-indigo-600 text-white shadow-sm"
                        : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            {/* 입주년차 (연식) 슬라이더 및 옵션 */}
            {activeFilterKey === "builtYear" && (
              <div className="space-y-3 py-1">
                <div className="flex justify-between text-xs font-black text-indigo-600">
                  <span>최대 입주년차</span>
                  <span>{filters.builtYear === 0 ? "전체 (연식 무관)" : `${filters.builtYear}년 이내 (${2026 - filters.builtYear}년 이후 준공)`}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={30}
                  step={5}
                  value={filters.builtYear}
                  onChange={(e) => setFilters({ ...filters, builtYear: Number(e.target.value) })}
                  className="w-full h-2.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-indigo-600"
                />
                <div className="flex justify-between text-[11px] text-slate-400 font-bold px-0.5">
                  <span>0(무관)</span>
                  <span>5년</span>
                  <span>10년</span>
                  <span>15년</span>
                  <span>20년</span>
                  <span>30년</span>
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 pt-1">
                  {[
                    { label: "전체", val: 0 },
                    { label: "5년 이내", val: 5 },
                    { label: "10년 이내", val: 10 },
                    { label: "15년 이내", val: 15 },
                    { label: "20년 이내", val: 20 },
                    { label: "30년 이내", val: 30 },
                  ].map((opt) => (
                    <button
                      key={opt.label}
                      onClick={() => setFilters({ ...filters, builtYear: opt.val })}
                      className={`py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        filters.builtYear === opt.val
                          ? "bg-indigo-600 text-white shadow-sm"
                          : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* 용적률 제한 슬라이더 및 옵션 */}
            {activeFilterKey === "far" && (
              <div className="space-y-3 py-1">
                <div className="flex justify-between text-xs font-black text-indigo-600">
                  <span>용적률 상한</span>
                  <span>{filters.far === 0 ? "전체 (제한 없음)" : `${filters.far}% 이하`}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={300}
                  step={20}
                  value={filters.far}
                  onChange={(e) => setFilters({ ...filters, far: Number(e.target.value) })}
                  className="w-full h-2.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-indigo-600"
                />
                <div className="flex justify-between text-[11px] text-slate-400 font-bold px-0.5">
                  <span>0(무관)</span>
                  <span>160%</span>
                  <span>200%</span>
                  <span>250%</span>
                  <span>300%</span>
                </div>
                <div className="grid grid-cols-4 sm:grid-cols-5 gap-1.5 pt-1">
                  {[
                    { label: "전체", val: 0 },
                    { label: "160%↓", val: 160 },
                    { label: "200%↓", val: 200 },
                    { label: "250%↓", val: 250 },
                    { label: "300%↓", val: 300 },
                  ].map((opt) => (
                    <button
                      key={opt.label}
                      onClick={() => setFilters({ ...filters, far: opt.val })}
                      className={`py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        filters.far === opt.val
                          ? "bg-indigo-600 text-white shadow-sm"
                          : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* 건폐율 제한 슬라이더 및 옵션 */}
            {activeFilterKey === "bcr" && (
              <div className="space-y-3 py-1">
                <div className="flex justify-between text-xs font-black text-indigo-600">
                  <span>건폐율 상한</span>
                  <span>{filters.bcr === 0 ? "전체 (제한 없음)" : `${filters.bcr}% 이하`}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={30}
                  step={2}
                  value={filters.bcr}
                  onChange={(e) => setFilters({ ...filters, bcr: Number(e.target.value) })}
                  className="w-full h-2.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-indigo-600"
                />
                <div className="flex justify-between text-[11px] text-slate-400 font-bold px-0.5">
                  <span>0(무관)</span>
                  <span>15%</span>
                  <span>20%</span>
                  <span>25%</span>
                  <span>30%</span>
                </div>
                <div className="grid grid-cols-4 sm:grid-cols-5 gap-1.5 pt-1">
                  {[
                    { label: "전체", val: 0 },
                    { label: "15%↓", val: 15 },
                    { label: "18%↓", val: 18 },
                    { label: "20%↓", val: 20 },
                    { label: "25%↓", val: 25 },
                  ].map((opt) => (
                    <button
                      key={opt.label}
                      onClick={() => setFilters({ ...filters, bcr: opt.val })}
                      className={`py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        filters.bcr === opt.val
                          ? "bg-indigo-600 text-white shadow-sm"
                          : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* 현관구조 옵션 */}
            {activeFilterKey === "hallType" && (
              <div className="flex gap-2">
                {["전체", "계단식", "복도식", "혼합식"].map((opt) => (
                  <button
                    key={opt}
                    onClick={() => setFilters({ ...filters, hallType: opt })}
                    className={`flex-1 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      filters.hallType === opt
                        ? "bg-indigo-600 text-white shadow-sm"
                        : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            )}

            {/* 난방방식 옵션 */}
            {activeFilterKey === "heatingType" && (
              <div className="flex gap-2">
                {["전체", "지역난방", "개별난방", "중앙난방"].map((opt) => (
                  <button
                    key={opt}
                    onClick={() => setFilters({ ...filters, heatingType: opt })}
                    className={`flex-1 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      filters.heatingType === opt
                        ? "bg-indigo-600 text-white shadow-sm"
                        : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            )}

            {/* 필터 접기 */}
            <div className="pt-2 border-t border-slate-200/80 flex justify-center">
              <button
                onClick={() => setActiveFilterKey(null)}
                className="w-full py-2 bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 hover:text-indigo-600 font-extrabold rounded-xl text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-sm"
              >
                <span>∧</span>
                <span>필터 창 접기</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ── 지도 뷰포트 ──────────────────────────────────────── */}
      <div className={fill ? "relative flex-1 min-h-0 overflow-hidden" : "relative rounded-3xl overflow-hidden shadow-xl border border-slate-200"}>
        {/* 상단 좌측 현재 화면 지역 및 단지수 실시간 안내 배지 */}
        <div className="absolute top-4 left-4 z-[20] pointer-events-none">
          <div className="bg-slate-900/85 backdrop-blur-md text-white px-3.5 py-1.5 rounded-full shadow-lg border border-slate-700/60 flex items-center gap-2 text-xs font-bold animate-fade-in">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
            <span>📍 {currentRegion}</span>
            <span className="text-slate-400">|</span>
            <span className="text-amber-300 font-extrabold">이 화면에 {visibleCount}개 단지</span>
          </div>
        </div>

        {/* 우측 수직 플로팅 툴바 */}
        <div className="absolute top-4 right-3 z-[20] flex flex-col gap-2">
          {/* 줌 버튼 */}
          <div className="flex flex-col bg-white/95 backdrop-blur rounded-2xl shadow-lg border border-slate-200/80 overflow-hidden">
            <button
              onClick={() => mapRef.current?.setLevel(mapRef.current.getLevel() - 1, { animate: true })}
              className="w-9 h-9 flex items-center justify-center text-slate-700 hover:bg-slate-100 font-bold text-lg cursor-pointer border-b border-slate-100 transition-colors"
              title="확대"
            >
              +
            </button>
            <button
              onClick={() => mapRef.current?.setLevel(mapRef.current.getLevel() + 1, { animate: true })}
              className="w-9 h-9 flex items-center justify-center text-slate-700 hover:bg-slate-100 font-bold text-lg cursor-pointer transition-colors"
              title="축소"
            >
              −
            </button>
          </div>

          {/* 탭 버튼 */}
          <div className="flex flex-col bg-white/95 backdrop-blur rounded-2xl shadow-lg border border-slate-200/80 py-1 text-[11px] font-bold text-slate-600">
            {(["지도", "주변", "거리", "분석"] as const).map((menu) => (
              <button
                key={menu}
                onClick={() => {
                  if (menu === "지도" && activeTab === "지도") {
                    setMapType((prev) => (prev === "ROADMAP" ? "HYBRID" : "ROADMAP"));
                    return;
                  }
                  if (menu !== "거리") setMeasurePoints([]);
                  setActiveTab(menu);
                }}
                title={
                  menu === "지도"
                    ? "일반지도 / 위성지도 전환"
                    : menu === "주변"
                      ? "주변 지하철·학교·마트·병원 탐색"
                      : menu === "거리"
                        ? "지도 클릭으로 직선거리·도보시간 측정"
                        : "현재 화면 단지 시세 요약 분석"
                }
                className={`px-2.5 py-1.5 transition-colors cursor-pointer text-center ${
                  activeTab === menu ? "text-indigo-600 bg-indigo-50 font-extrabold" : "hover:bg-slate-50"
                }`}
              >
                {menu === "지도" && mapType === "HYBRID" ? "위성" : menu}
              </button>
            ))}
          </div>

          {/* 내 위치 이동 버튼 */}
          <button
            onClick={() => {
              if (!mapRef.current || !window.kakao?.maps) return;
              const target = userPos ? userPos : { lat: 37.4950, lng: 127.0550 };
              mapRef.current.panTo(new window.kakao.maps.LatLng(target.lat, target.lng));
              // 버튼을 누른 때만 현재 위치를 새로 받는다 (필요하면 이때 권한을 묻는다)
              setIsGeoLoading(true);
              void locate({ timeout: 8000, maximumAge: 60000 }).then((pos) => {
                setIsGeoLoading(false);
                if (!pos || !mapRef.current || !window.kakao?.maps) return;
                geoResolvedRef.current = pos;
                setUserPos(pos);
                mapRef.current.panTo(new window.kakao.maps.LatLng(pos.lat, pos.lng));
              });
            }}
            className="w-9 h-9 bg-white/95 backdrop-blur rounded-2xl shadow-lg border border-slate-200/80 flex items-center justify-center text-indigo-600 hover:bg-indigo-50 transition-colors cursor-pointer"
            title="내 위치로"
          >
            🎯
          </button>
        </div>

        {/* 카카오 지도 컨테이너 */}
        <div ref={containerRef} style={{ height: fill ? "100%" : computedHeight }} className="w-full bg-slate-100 transition-[height] duration-200" />

        {/* geolocation 로딩 중 비차단형 플로팅 배지 (대치동 지도는 100% 즉시 노출 유지) */}
        {isGeoLoading && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-[30] pointer-events-none">
            <div className="bg-white/95 backdrop-blur-md px-3.5 py-1.5 rounded-full shadow-lg border border-indigo-100 flex items-center gap-2 animate-fadeIn">
              <span className="w-2 h-2 rounded-full bg-indigo-600 animate-ping" />
              <span className="text-[11px] font-bold text-slate-800">현재 위치 확인 중...</span>
            </div>
          </div>
        )}

        {/* [주변] 인프라 탐색 패널 */}
        {activeTab === "주변" && (
          <div className="absolute bottom-4 left-4 right-4 sm:right-auto sm:w-80 z-[25] rounded-2xl bg-white/95 backdrop-blur-md shadow-xl border border-slate-200 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-slate-900">주변 인프라 탐색 (반경 1.5km)</span>
              <button
                type="button"
                onClick={() => setActiveTab("지도")}
                className="text-xs font-bold text-slate-400 hover:text-slate-700"
              >
                닫기 ✕
              </button>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {NEARBY_CATEGORIES.map((cat) => (
                <button
                  key={cat.code}
                  type="button"
                  onClick={() => setNearbyCat(cat.code)}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
                    nearbyCat === cat.code
                      ? "bg-indigo-600 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {cat.icon} {cat.label}
                </button>
              ))}
            </div>
            <div className="mt-2.5 max-h-36 overflow-y-auto divide-y divide-slate-100 text-xs">
              {nearbyLoading ? (
                <p className="py-3 text-center text-slate-400">주변 시설 검색 중…</p>
              ) : nearbyPlaces.length === 0 ? (
                <p className="py-3 text-center text-slate-400">반경 내 검색 결과가 없습니다.</p>
              ) : (
                nearbyPlaces.slice(0, 5).map((place) => (
                  <button
                    key={place.id}
                    type="button"
                    onClick={() => {
                      if (!mapRef.current || !window.kakao?.maps) return;
                      mapRef.current.panTo(new window.kakao.maps.LatLng(place.lat, place.lng));
                    }}
                    className="flex w-full items-center justify-between gap-2 py-2 text-left hover:bg-slate-50 rounded-lg px-1 cursor-pointer"
                  >
                    <span className="truncate font-semibold text-slate-800">{place.name}</span>
                    <span className="shrink-0 font-bold text-indigo-600">
                      {place.distance >= 1000
                        ? `${(place.distance / 1000).toFixed(1)}km`
                        : `${place.distance}m`}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        )}

        {/* [거리] 직선거리 측정 HUD */}
        {activeTab === "거리" && (() => {
          let totalMeters = 0;
          for (let i = 1; i < measurePoints.length; i++) {
            totalMeters += haversineMeters(
              measurePoints[i - 1].lat,
              measurePoints[i - 1].lng,
              measurePoints[i].lat,
              measurePoints[i].lng
            );
          }
          const walkMinutes = totalMeters > 0 ? Math.max(1, Math.round(totalMeters / 75)) : 0;
          return (
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-[25] w-[92%] max-w-md rounded-2xl bg-slate-900/95 text-white px-4 py-3 shadow-xl border border-slate-700 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-bold text-indigo-300">거리 측정 모드</p>
                {measurePoints.length < 2 ? (
                  <p className="text-xs font-semibold text-slate-200 truncate">
                    {measurePoints.length === 0
                      ? "지도에서 첫 번째 지점을 클릭하세요"
                      : "다음 지점을 클릭하면 거리가 표시됩니다"}
                  </p>
                ) : (
                  <p className="text-sm font-black">
                    총 {totalMeters >= 1000 ? `${(totalMeters / 1000).toFixed(2)}km` : `${totalMeters}m`}{" "}
                    <span className="text-xs font-semibold text-amber-300">(도보 약 {walkMinutes}분)</span>
                  </p>
                )}
              </div>
              <div className="flex shrink-0 gap-1.5">
                {measurePoints.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setMeasurePoints([])}
                    className="rounded-xl bg-slate-700 px-2.5 py-1.5 text-[11px] font-bold hover:bg-slate-600 cursor-pointer"
                  >
                    초기화
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setMeasurePoints([]);
                    setActiveTab("지도");
                  }}
                  className="rounded-xl bg-indigo-600 px-2.5 py-1.5 text-[11px] font-bold hover:bg-indigo-500 cursor-pointer"
                >
                  종료
                </button>
              </div>
            </div>
          );
        })()}

        {/* [분석] 현재 화면 시세 요약 패널 */}
        {activeTab === "분석" && (() => {
          const valid = viewportSummaryApts.filter((a) => {
            const val = filters.tradeType === "매매" ? a.priceNum : (a.rentNum ?? 0);
            return !a.isRentalOnly && val > 0;
          });
          const valueOf = (a: AptMarker) =>
            filters.tradeType === "매매" ? a.priceNum : (a.rentNum ?? 0);
          const sortedDesc = [...valid].sort((a, b) => valueOf(b) - valueOf(a));
          const sortedAsc = [...valid].sort((a, b) => valueOf(a) - valueOf(b));
          const avgVal =
            valid.length > 0
              ? Math.round(valid.reduce((acc, cur) => acc + valueOf(cur), 0) / valid.length)
              : 0;

          return (
            <div className="absolute bottom-4 left-4 right-4 sm:right-auto sm:w-80 z-[25] rounded-2xl bg-white/95 backdrop-blur-md shadow-xl border border-slate-200 p-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-bold text-indigo-600">{currentRegion} 화면 분석</p>
                  <h3 className="text-sm font-black text-slate-900">
                    {filters.tradeType} 시세 요약 ({valid.length}개 단지)
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab("지도")}
                  className="text-xs font-bold text-slate-400 hover:text-slate-700"
                >
                  닫기 ✕
                </button>
              </div>

              {valid.length === 0 ? (
                <p className="mt-3 text-xs text-slate-500">
                  현재 화면에 실거래 시세가 있는 단지가 없습니다. 지도를 이동하거나 축소해 보세요.
                </p>
              ) : (
                <div className="mt-3 space-y-3 text-xs">
                  <div className="rounded-xl bg-indigo-50 px-3 py-2 flex items-center justify-between">
                    <span className="font-bold text-slate-700">화면 평균 시세</span>
                    <span className="text-sm font-black text-indigo-700">{formatPrice(avgVal)}</span>
                  </div>

                  <div>
                    <p className="font-extrabold text-slate-700 mb-1">최고가 TOP 3</p>
                    <div className="space-y-1">
                      {sortedDesc.slice(0, 3).map((apt) => (
                        <button
                          key={`high-${apt.id}`}
                          type="button"
                          onClick={() => {
                            setSelectedApt(apt);
                            if (mapRef.current && window.kakao?.maps) {
                              mapRef.current.panTo(new window.kakao.maps.LatLng(apt.lat, apt.lng));
                            }
                          }}
                          className="flex w-full items-center justify-between rounded-lg px-2 py-1 hover:bg-slate-50 text-left cursor-pointer"
                        >
                          <span className="truncate font-semibold text-slate-800">{apt.name}</span>
                          <span className="shrink-0 font-black text-rose-600">{formatPrice(valueOf(apt))}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <p className="font-extrabold text-slate-700 mb-1">가성비 TOP 3</p>
                    <div className="space-y-1">
                      {sortedAsc.slice(0, 3).map((apt) => (
                        <button
                          key={`low-${apt.id}`}
                          type="button"
                          onClick={() => {
                            setSelectedApt(apt);
                            if (mapRef.current && window.kakao?.maps) {
                              mapRef.current.panTo(new window.kakao.maps.LatLng(apt.lat, apt.lng));
                            }
                          }}
                          className="flex w-full items-center justify-between rounded-lg px-2 py-1 hover:bg-slate-50 text-left cursor-pointer"
                        >
                          <span className="truncate font-semibold text-slate-800">{apt.name}</span>
                          <span className="shrink-0 font-black text-emerald-700">{formatPrice(valueOf(apt))}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })()}

        {/* 선택 단지 팝업 카드 */}
        {selectedApt && (() => {
          const normName = normalizeAptName(selectedApt.name);
          // [단일 출처 원칙] 카드 가격도 마커와 동일한 R2 거래값을 사용합니다.
          const sale = markerPriceCacheRef.current.get(selectedApt.id)?.sale;
          const isRentalOnly = selectedApt.isRentalOnly === true && !sale;
          const priceUnknown = !markerPriceCacheRef.current.has(selectedApt.id);
          const resolvedPriceNum = sale?.amount || 0;
          const displayPrice = resolvedPriceNum ? formatPrice(resolvedPriceNum) : "-";
          const displayPyeong = sale?.pyeong || selectedApt.pyeong;
          const hasPrice = resolvedPriceNum > 0 && displayPrice !== "-";

          // [단지 상세 분석보기와 100% 일치] 상세 페이지에서 사용하는 마스터 데이터(APARTMENTS_DATA) 우선 매칭
          const masterDetail = APARTMENTS_DATA.find((a) => a.id === selectedApt.id) ||
            APARTMENTS_DATA.find((a) => normalizeAptName(a.name) === normName);

          const currentHousehold = (masterDetail?.household_count && masterDetail.household_count > 0)
            ? masterDetail.household_count
            : (selectedApt.householdCount || kaptInfo?.householdCount);

          const currentBuiltYear = masterDetail?.built_year || selectedApt.builtYear || kaptInfo?.builtYear;

          // 전세/갭: realtimeTx가 live 기반으로 이미 계산된 값 → 그대로 사용
          const jeonseStr = isRentalOnly ? undefined : realtimeTx?.jeonsePriceStr;
          const gapStr = isRentalOnly || sale?.rightsOnly ? undefined : realtimeTx?.gapPriceStr;
          const jeonseRatio = sale?.rightsOnly ? undefined : realtimeTx?.jeonseRatio ?? selectedApt.jeonseRatio;
          const hasJeonse = !isRentalOnly && jeonseStr && jeonseStr !== "가격없음";

          return (
            <div className={`absolute ${fill ? "bottom-16 md:bottom-4" : "bottom-4"} left-4 right-4 sm:right-auto z-[25] bg-white rounded-3xl shadow-2xl border border-slate-200/90 p-5 sm:w-88 animate-slide-up`}>
              <button
                onClick={() => setSelectedApt(null)}
                className="absolute top-3.5 right-4 text-slate-400 hover:text-slate-700 text-xl font-bold cursor-pointer leading-none"
              >
                ×
              </button>
              {/* 단지 소재지: 줄바꿈 없이 깔끔하게 한 줄 표출 */}
              <div className="flex items-center gap-1.5 text-xs font-semibold text-indigo-600 mb-1.5 pr-8 whitespace-nowrap overflow-hidden">
                <span className="truncate">📍 {selectedApt.region}</span>
              </div>
              <div className="flex items-center gap-2 mb-2.5 pr-6">
                <div className="text-lg font-extrabold text-slate-900 leading-tight truncate">{selectedApt.name}</div>
                {isRentalOnly && (
                  <span className="shrink-0 text-[10px] font-black px-1.5 py-0.5 rounded-full bg-violet-100 text-violet-700 border border-violet-200">
                    청년안심주택
                  </span>
                )}
              </div>

              {/* 임대전용 단지: 매매가 대신 임대 안내 배너 표시 */}
              {isRentalOnly ? (
                <div className="bg-violet-50 border border-violet-200/80 rounded-2xl p-3 mb-2.5 text-xs text-violet-800">
                  <div className="font-extrabold mb-1">🏠 공공지원 민간임대 전용 단지</div>
                  <div className="text-violet-600 leading-relaxed">
                    청년·신혼부부 대상 임대주택으로, <b>매매 거래는 불가능</b>합니다.<br />
                    임대보증금 및 거주 조건은 임대 관리 주체를 통해 확인하세요.
                  </div>
                </div>
              ) : priceUnknown ? (
                <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-3 mb-2.5 text-xs text-slate-500">
                  {cardPriceFailedId === selectedApt.id ? "실거래가를 불러오지 못했어요. 상세 분석에서 확인해 주세요." : "실거래가를 불러오는 중…"}
                </div>
              ) : !hasPrice ? (
              /* 실거래 없는 단지: 호갱노노 스타일 안내 배너 */
              <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-3 mb-2.5 text-xs text-slate-600">
                <div className="font-extrabold mb-1 text-slate-700">📊 최근 매매 거래 내역 없음</div>
                <div className="text-slate-500 leading-relaxed">
                  국토교통부 실거래 신고 기준, 최근 거래 내역이 없는 단지입니다.<br />
                  임대 단지이거나 거래가 드문 단지일 수 있어요. 과거 거래 이력은 단지 상세에서 확인하세요.
                </div>
              </div>
              ) : (
              /* 시세 3종: realtimeTx(live 캐시 반영값) 최우선 사용 → 마커와 100% 동일 */
              <div className="grid grid-cols-3 gap-1.5 mb-2.5">
                <div className="bg-rose-50/80 rounded-2xl p-2.5 border border-rose-100/90 text-center">
                  <div className="text-[10px] text-rose-500 font-bold mb-0.5">
                    {sale?.rightsOnly ? "분양·입주권 최근 1개월" : "매매 최근 1개월"}
                  </div>
                  <div className="text-base font-black text-rose-700 leading-tight">
                    {hasPrice ? displayPrice : "-"}
                  </div>
                  <div className="text-[9px] text-rose-500 mt-0.5 font-bold">
                    {hasPrice ? `${displayPyeong}평` : "가격없음"}
                  </div>
                </div>
                <div className="bg-blue-50/80 rounded-2xl p-2.5 border border-blue-100/90 text-center">
                  <div className="text-[10px] text-blue-500 font-bold mb-0.5">전세 시세</div>
                  <div className="text-base font-black text-blue-700 leading-tight">
                    {hasJeonse ? jeonseStr : "-"}
                  </div>
                  <div className="text-[9px] text-blue-500 mt-0.5 font-bold">
                    {hasJeonse ? `전세가율 ${jeonseRatio !== undefined && jeonseRatio !== null ? `${jeonseRatio}%` : "-"}` : "가격없음"}
                  </div>
                </div>
                <div className="bg-emerald-50/80 rounded-2xl p-2.5 border border-emerald-100/90 text-center">
                  <div className="text-[10px] text-emerald-600 font-bold mb-0.5">월세<br/>(국토부 신고)</div>
                  <div className="text-xs font-black text-emerald-800 leading-tight mt-1">
                    {realtimeTx?.monthlyRentStr || "-"}
                  </div>
                  <div className="text-[9px] text-emerald-600 mt-0.5 font-bold">
                    {realtimeTx?.monthlyDepositStr ? `보 ${realtimeTx.monthlyDepositStr}` : "거래내역 확인"}
                  </div>
                </div>
              </div>
              )}

              {/* 갭가격 및 단지 주요 지표 */}
              <div className="flex items-center justify-between text-[11px] bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-200/70 mb-3 text-slate-600">
                <span>
                  {isRentalOnly ? "임대전용" : "갭투자"}{" "}
                  <b className="text-indigo-600 font-bold">
                    {isRentalOnly ? "매매불가" : (gapStr && gapStr !== "가격없음" ? gapStr : "-")}
                  </b>
                </span>
                <span className="text-slate-300">|</span>
                <span>{currentHousehold ? `${currentHousehold.toLocaleString()}세대` : "-"}</span>
                <span className="text-slate-300">|</span>
                <span>{currentBuiltYear ? `${currentBuiltYear}년식` : "-"}</span>
              </div>

              <div className="grid grid-cols-2 gap-2">
              <CompareButton
                aptId={selectedApt.id}
                onAdded={() => setSelectedApt(null)}
                className="w-full py-3 px-1 bg-white border border-indigo-300 text-indigo-700 hover:bg-indigo-50 rounded-2xl text-sm font-bold transition-all cursor-pointer whitespace-nowrap"
              />
              <Link
                href={`/apt/${selectedApt.id}`}
                onPointerEnter={() => preloadApartmentTransactions(selectedApt.id, { name: selectedApt.name, region: selectedApt.region, district: selectedApt.district })}
                onFocus={() => preloadApartmentTransactions(selectedApt.id, { name: selectedApt.name, region: selectedApt.region, district: selectedApt.district })}
                onTouchStart={() => preloadApartmentTransactions(selectedApt.id, { name: selectedApt.name, region: selectedApt.region, district: selectedApt.district })}
                className="block w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white text-center rounded-2xl text-sm font-bold shadow-md shadow-indigo-200 transition-all cursor-pointer"
              >
                상세 보기 →
              </Link>
              </div>
            </div>
          );
        })()}
      </div>

      {/* 종합 14개 필터 모달 */}
      {isModalOpen && (
        <div className="fixed inset-0 z-[2000] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-2xl w-full max-h-[85vh] overflow-y-auto p-6 sm:p-8 space-y-6 shadow-2xl animate-fade-in">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-xl font-extrabold text-slate-900 flex items-center gap-2">
                  <span>🎛️</span> 호갱노노 맞춤 조건 필터 설정
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">14가지 세부 조건으로 아파트 실거래가를 탐색하세요.</p>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 text-2xl font-bold cursor-pointer"
              >
                ×
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">1. 거래 유형</label>
                <div className="flex bg-slate-100 p-1 rounded-2xl text-xs font-bold">
                  {(["매매", "전세", "월세"] as const).map((t) => (
                    <button
                      key={t}
                      onClick={() => setFilters({ ...filters, tradeType: t })}
                      className={`flex-1 py-2 rounded-xl transition-all cursor-pointer ${
                        filters.tradeType === t ? "bg-indigo-600 text-white shadow-sm" : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">2. 평형 선택</label>
                <div className="flex bg-slate-100 p-1 rounded-2xl text-xs font-bold">
                  {[
                    { label: "전체", val: 0 },
                    { label: "20평대", val: 20 },
                    { label: "30평대", val: 30 },
                    { label: "40평대↑", val: 40 },
                  ].map((opt) => (
                    <button
                      key={opt.label}
                      onClick={() => setFilters({ ...filters, pyeong: opt.val })}
                      className={`flex-1 py-2 rounded-xl transition-all cursor-pointer ${
                        filters.pyeong === opt.val ? "bg-indigo-600 text-white shadow-sm" : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100 flex gap-3">
              <button
                onClick={handleResetFilters}
                className="flex-1 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-2xl text-xs transition-colors cursor-pointer"
              >
                🔄 전체 필터 초기화
              </button>
              <button
                onClick={() => setIsModalOpen(false)}
                className="flex-[2] py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-2xl text-xs shadow-md transition-colors cursor-pointer"
              >
                조건 적용하기 ({filterMarkers(APT_MARKERS).length}개 단지 탐색)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
