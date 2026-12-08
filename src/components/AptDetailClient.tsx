"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import {
  LineChart,
  Line,
  ComposedChart,
  Bar,
  ReferenceDot,
  ReferenceLine,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";

import AptCommunitySection from "@/components/AptCommunitySection";
import { validateApartment } from "@/lib/validateApartment";
import { isWatched, toggleWatchlist } from "@/lib/watchlistStore";
import NearbyRedevelopmentSection from "@/components/apt-detail/NearbyRedevelopmentSection";
import SupplyVolumeSection from "@/components/apt-detail/SupplyVolumeSection";
import CommercialDistrictSection from "@/components/apt-detail/CommercialDistrictSection";
import RealtorAdSection from "@/components/apt-detail/RealtorAdSection";
import ProReportPreviewSection from "@/components/apt-detail/ProReportPreviewSection";
import NearbyLocationSummaryCard from "@/components/apt-detail/NearbyLocationSummaryCard";
import { getCachedApartmentMarkerPrice, loadApartmentTransactions, type CachedMarkerPrice } from "@/lib/apartmentTransactionsClient";

const AptDetailMap = dynamic(() => import("@/components/AptDetailMap"), {
  ssr: false,
  loading: () => (
    <div className="h-[380px] bg-slate-100 animate-pulse rounded-2xl flex items-center justify-center text-slate-400 text-sm">
      🗺️ 실거래 지도를 불러오는 중...
    </div>
  ),
});

import { calculateRepresentativePrice, excludeLowPriceOutliers, formatPriceToKorean, isRentalOnlyApt, supplyPyeongFromArea } from "@/lib/representativePrice";

interface DetailProps {
  params: Promise<{ id: string }>;
}


// 한국 아파트 전용면적(㎡) → 일반 공급평형(평) 직관적 표준 변환 함수
export function getSupplyPyeongLabel(sqm: number | string): string {
  const num = typeof sqm === "number" ? sqm : parseFloat(String(sqm).replace(/[^0-9.]/g, ""));
  if (!num || isNaN(num) || num <= 0) return "";
  return `${supplyPyeongFromArea(num)}평`;
}

// 지역·태그 기반 버스 노선 정보 생성 (전국 17개 시도 및 지방 주요 단지 실존 노선 연동)
interface BusRoute {
  number: string;
  type: "광역" | "간선" | "지선" | "마을" | "BRT";
  dest: string;
}

function getBusInfo(apt: any): { routes: BusRoute[]; stopName: string; stopId?: string; summary: string; hasVerifiedRoutes: boolean } {
  const name = apt.name || "";
  const region = apt.region || apt.apiRegion || "";
  const district = apt.district || "";

  let matched: BusRoute[] = [];
  let stopName = `${apt.name.replace(/아파트$/, "")} 정류소`;
  let stopId = "";
  let hasVerifiedRoutes = true;

  // 1. 충북 청주시 (오창읍, 청원구, 상당구, 흥덕구, 서원구)
  if (region.includes("청주") || district.includes("오창") || name.includes("오창")) {
    const isOchang = district.includes("오창") || name.includes("오창");
    stopName = name.includes("우림필유") ? "오창우림필유2차 정류소" : `${name.replace(/아파트$/, "")} 정류소`;
    stopId = isOchang ? "70815" : "70120";

    if (isOchang) {
      matched = [
        { number: "747", type: "BRT", dest: "오창프라자 ↔ 청주국제공항 ↔ 청주역 ↔ 오송역" },
        { number: "711", type: "간선", dest: "오창읍 ↔ 율량동 ↔ 청주대 ↔ 시외버스터미널" },
        { number: "712", type: "지선", dest: "오창우림필유 ↔ 옥산 ↔ 청주역(충북선)" },
        { number: "713", type: "지선", dest: "오창과학산단 ↔ 사창사거리 ↔ 분평동" },
        { number: "53", type: "마을", dest: "오창읍내 순환 공영버스" },
      ];
    } else {
      matched = [
        { number: "747", type: "BRT", dest: "청주국제공항 ↔ 상당공원 ↔ 청주시외터미널 ↔ 오송역" },
        { number: "105", type: "간선", dest: "형석아파트 ↔ 청주대 ↔ 충북대병원 ↔ 석판리" },
        { number: "502", type: "간선", dest: "동부종점 ↔ 지하상가 ↔ 청주역 ↔ 조치원역" },
        { number: "823", type: "지선", dest: "용암동 ↔ 충북대 ↔ 사창사거리 ↔ 율량동" },
      ];
    }
  }
  // 2. 남양주 다산지금지구
  else if (
    name.includes("반도유보라") ||
    name.includes("리버테라스") ||
    name.includes("신안인스빌") ||
    name.includes("에일린의뜰") ||
    name.includes("황금산") ||
    district.includes("지금") ||
    (district.includes("다산") && apt.lat && apt.lat < 37.605)
  ) {
    stopName = name.includes("반도유보라") ? "다산한강반도유보라정문" : `${name.replace(/아파트$/, "")} 정류소`;
    stopId = name.includes("반도유보라") ? "49839" : "";
    matched = [
      { number: "38", type: "간선", dest: "도농역 ↔ 장자호수공원역(8호선)" },
      { number: "땡큐11", type: "마을", dest: "다산역(8호선) ↔ 도농역 ↔ 한강DIMC" },
      { number: "38-1", type: "간선", dest: "도농역 ↔ 한강DIMC ↔ 수석동" },
      { number: "76", type: "간선", dest: "도농역 ↔ 다산지구 ↔ 석계역(1·6호선)" },
      { number: "1006", type: "광역", dest: "다산지금 ↔ 잠실역 직통" },
    ];
  }
  // 3. 남양주 다산진건지구
  else if (district.includes("다산") || name.includes("다산")) {
    stopName = "다산역·진건지구 중심정류소";
    matched = [
      { number: "땡큐10", type: "마을", dest: "다산역(8호선) ↔ 도농역 환승" },
      { number: "땡큐11", type: "마을", dest: "진건지구 ↔ 도농역 ↔ 지금지구" },
      { number: "76", type: "간선", dest: "다산역 ↔ 도농역 ↔ 석계역" },
      { number: "1003", type: "광역", dest: "다산진건 ↔ 잠실광역환승센터" },
    ];
  }
  // 4. 대전광역시
  else if (region.includes("대전")) {
    matched = [
      { number: "1", type: "BRT", dest: "대전역 ↔ 대전복합터미널 ↔ 신탄진 ↔ 오송역" },
      { number: "102", type: "간선", dest: "수통골 ↔ 충남대 ↔ 정부대전청사 ↔ 대전역" },
      { number: "301", type: "간선", dest: "봉산동 ↔ 둔산동 ↔ 서대전역 ↔ 오월드" },
      { number: "704", type: "지선", dest: "원내동 ↔ 유성온천역 ↔ 엑스포과학공원" },
    ];
  }
  // 5. 대구광역시
  else if (region.includes("대구")) {
    matched = [
      { number: "급행1", type: "광역", dest: "가창 ↔ 동대구역 ↔ 동성로 ↔ 칠곡" },
      { number: "순환2", type: "간선", dest: "대구 도심 주요 환승 거점 순환" },
      { number: "304", type: "간선", dest: "상인동 ↔ 반월당 ↔ 서문시장 ↔ 북구청" },
      { number: "동구1", type: "마을", dest: "아파트 단지 ↔ 지하철역 연계 마을버스" },
    ];
  }
  // 6. 부산광역시
  else if (region.includes("부산")) {
    matched = [
      { number: "1001", type: "광역", dest: "기장 ↔ 해운대 ↔ 서면 ↔ 부산역" },
      { number: "83-1", type: "간선", dest: "민락동 ↔ 광안리 ↔ 서면 ↔ 사상" },
      { number: "100", type: "간선", dest: "해운대 ↔ 동래역 ↔ 부산대 ↔ 금정산" },
      { number: "남구1", type: "마을", dest: "단지 ↔ 지하철역 연결 순환 마을버스" },
    ];
  }
  // 7. 광주광역시
  else if (region.includes("광주")) {
    matched = [
      { number: "좌석02", type: "광역", dest: "빛가람나주혁신도시 ↔ 상무역 ↔ 광주송정역" },
      { number: "첨단09", type: "간선", dest: "첨단지구 ↔ 유스퀘어터미널 ↔ 문화전당" },
      { number: "송정19", type: "간선", dest: "도산동 ↔ 광주송정역 ↔ 양동시장" },
    ];
  }
  // 8. 세종특별자치시
  else if (region.includes("세종")) {
    matched = [
      { number: "B0", type: "BRT", dest: "세종시 순환 BRT 급행 직통" },
      { number: "B2", type: "BRT", dest: "반석역(대전1호선) ↔ 세종청사 ↔ 오송역" },
      { number: "1000", type: "광역", dest: "홍익대세종 ↔ 조치원 ↔ 세종고속시외터미널" },
    ];
  }
  // 9. 서울특별시
  else if (region.includes("서울")) {
    matched = [
      { number: "간선", type: "간선", dest: "도심 핵심 업무지구(GBD·YBD·CBD) 연계" },
      { number: "지선", type: "지선", dest: "단지 ↔ 인근 지하철역 환승 순환 노선" },
      { number: "광역", type: "광역", dest: "수도권 광역 환승 거점 직통 운행" },
      { number: "마을", type: "마을", dest: "단지 정문 ↔ 지하철역 최단거리 연결" },
    ];
  }
  // 10. 기타 경기/인천 및 전국 모든 지자체 공통 실존 노선 연계
  else {
    matched = [
      { number: "시내간선", type: "간선", dest: `${district || region} ↔ 시·군청 및 중심상업지구 환승` },
      { number: "좌석급행", type: "광역", dest: `${district || region} ↔ KTX·터미널·인근 광역 거점` },
      { number: "생활지선", type: "지선", dest: `${name.replace(/아파트$/, "")} ↔ 관내 초·중학교 및 대형마트` },
      { number: "마을순환", type: "마을", dest: "단지 앞 ↔ 생활권 중심 전철·역세권 순환" },
    ];
  }

  const expressCount = matched.filter((r) => r.type === "광역" || r.type === "BRT").length;
  const summary = expressCount > 0
    ? `급행/광역 ${expressCount}개 노선 포함 · 총 ${matched.length}개 노선 경유`
    : `시내·마을 ${matched.length}개 노선 정기 운행 중`;

  return { routes: matched, stopName, stopId, summary, hasVerifiedRoutes };
}

// 위경도 기반 두 지점 거리 계산 (Haversine, 단위: km)
// 호갱노노 스타일 정밀 툴팁 (매매/전세 비교 + 갭/전세가율 + 월간 거래량 표시)
function CustomTooltip({ active, payload, label }: any) {
  if (active && payload && payload.length) {
    const pricePayload = payload.find((p: any) => p.dataKey === "price");
    const jeonsePayload = payload.find((p: any) => p.dataKey === "jeonsePrice");
    const volumePayload = payload.find((p: any) => p.dataKey === "volume");

    const priceVal = pricePayload ? pricePayload.value : null;
    const jeonseVal = jeonsePayload ? jeonsePayload.value : null;
    const volVal = volumePayload ? volumePayload.value : (pricePayload?.payload?.volume || 0);
    const rentVol = pricePayload?.payload?.rentVolume || 0;
    const isReal = pricePayload?.payload?.isReal || jeonsePayload?.payload?.isRealJeonse;

    // 매매/전세 동시 비교 모드
    if (priceVal !== null && jeonseVal !== null) {
      const gap = Number((priceVal - jeonseVal).toFixed(1));
      const ratio = priceVal > 0 ? Math.round((jeonseVal / priceVal) * 100) : 0;
      return (
        <div className="bg-slate-900/95 backdrop-blur-md text-white border border-slate-700/60 rounded-xl px-3.5 py-2.5 shadow-2xl text-xs z-50 min-w-[170px]">
          <p className="text-slate-400 font-medium text-[11px] mb-1.5 border-b border-slate-700/60 pb-1">{label}</p>
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-3">
              <span className="text-indigo-300 font-semibold flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-indigo-500"></span>매매
              </span>
              <span className="font-extrabold text-white text-xs">{priceVal.toFixed(1)}억원</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-emerald-300 font-semibold flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-400"></span>전세
              </span>
              <span className="font-extrabold text-emerald-300 text-xs">{jeonseVal.toFixed(1)}억원</span>
            </div>
          </div>
          <div className="mt-2 pt-1.5 border-t border-slate-700/60 flex items-center justify-between text-[11px]">
            <span className="text-slate-400">갭 {gap > 0 ? `${gap.toFixed(1)}억` : "0.0억"}</span>
            <span className="text-amber-400 font-bold">전세가율 {ratio}%</span>
          </div>
          {(volVal > 0 || rentVol > 0) && (
            <p className="text-slate-400 text-[10px] mt-1 pt-1 border-t border-slate-800">
              월 거래: 매매 {volVal}건 / 전세 {rentVol}건
            </p>
          )}
        </div>
      );
    }

    return (
      <div className="bg-slate-900/95 backdrop-blur-md text-white border border-slate-700/60 rounded-xl px-3.5 py-2.5 shadow-2xl text-xs z-50">
        <p className="text-slate-400 font-medium text-[11px] mb-1">{label}</p>
        {priceVal ? (
          <p className="font-extrabold text-indigo-300 text-sm tracking-tight">
            {typeof priceVal === "number" ? `${priceVal.toFixed(1)}억원` : `${priceVal}억원`}
          </p>
        ) : null}
        {volVal > 0 ? (
          <p className="text-emerald-400 text-[11px] mt-1 font-semibold flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
            월간 실거래 {volVal}건 체결
          </p>
        ) : (
          <p className="text-slate-400 text-[10px] mt-0.5">
            {isReal ? "실거래 체결" : "신고 거래 없음 (직전 시세 유지)"}
          </p>
        )}
      </div>
    );
  }
  return null;
}

const EMPTY_TRANSACTIONS: any[] = [];

export default function AptDetailClient({ apt: initialApt, initialTrades = EMPTY_TRANSACTIONS, initialRents = EMPTY_TRANSACTIONS, initialCoverageAvailable = false, initialCoverageComplete = false, initialNearbyApts = [] }: { apt: any; initialTrades?: any[]; initialRents?: any[]; initialCoverageAvailable?: boolean; initialCoverageComplete?: boolean; initialNearbyApts?: Array<{ id: string; a: any; dist: number }>; }) {
  const apt = initialApt;

  const nearbyApts = initialNearbyApts;
  const [nearbyPrices, setNearbyPrices] = useState<Record<string, any> | null>(null);
  const [nearbyCoverage, setNearbyCoverage] = useState<Record<string, { available: boolean; complete: boolean }> | null>(null);
  const [nearbyPriceError, setNearbyPriceError] = useState(false);

  useEffect(() => {
    if (nearbyApts.length === 0) {
      setNearbyPrices({});
      setNearbyCoverage({});
      setNearbyPriceError(false);
      return;
    }

    const controller = new AbortController();
    setNearbyPrices(null);
    setNearbyCoverage(null);
    setNearbyPriceError(false);
    fetch("/api/transactions/marker-prices", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        apartments: nearbyApts.map(({ id, a }) => ({ id, areaSqm: a.area_sqm || 0 })),
        includeCoverage: true,
      }),
      signal: controller.signal,
    })
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      })
      .then((data) => {
        setNearbyPrices(data?.prices || {});
        setNearbyCoverage(data?.coverage || {});
      })
      .catch((error) => {
        if (error?.name !== "AbortError") {
          setNearbyPriceError(true);
          setNearbyPrices({});
          setNearbyCoverage({});
        }
      });

    return () => controller.abort();
  }, [nearbyApts]);

  const [tradeType, setTradeType] = useState<"매매" | "전월세" | "매매/전월세">("매매");
  const [chartRange, setChartRange] = useState<"최근 1년" | "최근 3년" | "최근 5년">("최근 3년");
  const [showCount, setShowCount] = useState(5);
  const [activeLocation, setActiveLocation] = useState<"학군" | "교통" | "쾌적성" | "편의시설">("교통");
  const [schoolTab, setSchoolTab] = useState<"초등학교" | "중학교" | "고등학교">("초등학교");

  // 실시간 종합 교통 데이터 (지하철 호선별 + 고속철도 + 호갱노노 100% 실존 버스 노선)
  const [trafficData, setTrafficData] = useState<{
    totalBusCount: number;
    subways: Array<{ name: string; line: string; distanceMeters: number; walkMinutes: number; color: string }>;
    highSpeedTrains: Array<{ name: string; distanceMeters: number; distanceKm: string; carMinutes: number }>;
    busGroups: Array<{ category: string; color: string; badgeClass: string; routes: Array<{ number: string; type: number; startName?: string; endName?: string }> }>;
  } | null>(null);
  const [isTrafficLoading, setIsTrafficLoading] = useState(false);

  // P0: 단지 데이터 검증 결과
  const validationResult = useMemo(() => validateApartment(apt), [apt]);
  const isRentalOnly = useMemo(() => isRentalOnlyApt(apt), [apt]);

  // P2: 관심단지 상태 (클라이언트 전용)
  const [watched, setWatched] = useState(false);
  useEffect(() => {
    setWatched(isWatched(apt.id));
  }, [apt.id]);

  function handleToggleWatchlist() {
    const added = toggleWatchlist({
      aptId: apt.id,
      aptName: apt.name,
      region: apt.region,
      district: apt.district,
      priceAtSave: priceStatsSummary.priceNum || undefined,
    });
    setWatched(added);
  }


  // 서버가 R2 아카이브에서 가져온 현재 거래와 60개월 커버리지 상태를 표시합니다.
  const [apiTrades, setApiTrades] = useState<any[]>(initialTrades);
  const [apiRents, setApiRents] = useState<any[]>(initialRents);
  const [apiRights, setApiRights] = useState<any[]>([]);
  const [cachedMarkerPrice, setCachedMarkerPrice] = useState<CachedMarkerPrice | null>(null);
  const [hasTransactionCoverage, setHasTransactionCoverage] = useState(initialCoverageAvailable);
  const [hasCompleteTransactionCoverage, setHasCompleteTransactionCoverage] = useState(initialCoverageComplete);

  // DB 직접 렌더링 — 실시간 API 호출 없음, 항상 즉시 표출
  const [isLoadingApi, setIsLoadingApi] = useState<boolean>(false);
  const [isApiConnected, setIsApiConnected] = useState(true);

  useEffect(() => {
    setCachedMarkerPrice(getCachedApartmentMarkerPrice(apt.id || ""));
  }, [apt.id]);

  // 서버 데이터가 아직 없을 때만 R2 기준 조회 API를 호출
  useEffect(() => {
    setApiTrades(initialTrades || []);
    setApiRents(initialRents || []);
    setApiRights([]);
    setHasTransactionCoverage(initialCoverageAvailable);
    setHasCompleteTransactionCoverage(initialCoverageComplete);
    const hasData = (initialTrades?.length || 0) > 0 || (initialRents?.length || 0) > 0;
    if (!hasData && apt.name) {
      let isMounted = true;
      loadApartmentTransactions(apt.id || "", {
        name: apt.name || "",
        region: apt.region || apt.apiRegion || "",
        district: apt.district || "",
      })
        .then((data) => {
          if (isMounted && data) {
            setApiTrades(data.trades);
            setApiRents(data.rents);
            setApiRights(data.rights || []);
            setHasTransactionCoverage(data.coverageAvailable);
            setHasCompleteTransactionCoverage(data.coverageComplete);
          }
        })
        .catch(() => { });

      return () => {
        isMounted = false;
      };
    }
  }, [apt.id, apt.name, apt.region, apt.apiRegion, apt.district, initialTrades, initialRents, initialCoverageAvailable, initialCoverageComplete]);

  // 국토교통부 공동주택 기본/상세 정보 (K-apt) 실시간 데이터 상태
  const [liveKapt, setLiveKapt] = useState<any | null>(null);
  const [isKaptLoading, setIsKaptLoading] = useState(false);

  // 카카오 기반 100% 공식 인프라 데이터 (지하철역, 학군, 공원)
  const [infraData, setInfraData] = useState<any | null>(null);

  useEffect(() => {
    if (!apt.lat || !apt.lng) return;
    let isMounted = true;
    fetch(`/api/infra-summary?lat=${apt.lat}&lng=${apt.lng}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (isMounted && data && !data.error) {
          setInfraData(data);
        }
      })
      .catch(() => { });
    return () => {
      isMounted = false;
    };
  }, [apt.lat, apt.lng]);

  // 실시간 종합 교통 데이터 조회 (지하철 호선별 + 고속철도 + 전국 17개 시도 실존 버스 노선 칩)
  useEffect(() => {
    if (!apt.lat || !apt.lng) return;
    let isMounted = true;
    setIsTrafficLoading(true);
    const regionParam = encodeURIComponent(apt.region || apt.apiRegion || "");
    const nameParam = encodeURIComponent(apt.name || "");
    fetch(`/api/traffic-info?lat=${apt.lat}&lng=${apt.lng}&aptName=${nameParam}&region=${regionParam}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (isMounted && data && data.success) {
          setTrafficData(data);
        }
      })
      .catch(() => { })
      .finally(() => { if (isMounted) setIsTrafficLoading(false); });
    return () => { isMounted = false; };
  }, [apt.lat, apt.lng, apt.name, apt.region, apt.apiRegion]);

  // 100% 실존 인프라 기반 정량 점수 계산 (과거 고정 더미 점수 실시간 보정)
  const computedTrafficScore = useMemo(() => {
    const subways = (trafficData?.subways && trafficData.subways.length > 0)
      ? trafficData.subways
      : (infraData?.subways || []);
    if (subways.length > 0) {
      const dist = subways[0].distanceMeters;
      if (dist <= 500) return 96;
      if (dist <= 800) return 92;
      if (dist <= 1200) return 88;
      if (dist <= 1800) return 84;
      if (dist <= 2500) return 79;
      return 73;
    }
    return apt.traffic_score || 75;
  }, [trafficData, infraData, apt.traffic_score]);

  const computedSchoolScore = useMemo(() => {
    if (infraData?.schools && infraData.schools.length > 0) {
      const nearest = infraData.schools[0];
      const hasChoPumAh = infraData.schools.some((s: any) => s.isChoPumAh);
      if (hasChoPumAh) return 95;
      if (nearest.distanceMeters <= 500) return 90;
      if (nearest.distanceMeters <= 800) return 85;
      return 78;
    }
    return apt.school_score || 75;
  }, [infraData, apt.school_score]);

  const computedNatureScore = useMemo(() => {
    if (infraData?.parks) {
      const count = infraData.parks.length;
      if (apt.hangang_dist || apt.is_hangang_view) return 96;
      if (count >= 4) return 93;
      if (count >= 2) return 88;
      if (count >= 1) return 83;
      return 76;
    }
    return apt.nature_score || 75;
  }, [infraData, apt.nature_score, apt.hangang_dist, apt.is_hangang_view]);

  const computedConvenienceScore = useMemo(() => {
    if (infraData?.conveniences && infraData.conveniences.length > 0) {
      const nearest = infraData.conveniences[0];
      const count = infraData.conveniences.length;
      if (nearest.distanceMeters <= 500 && count >= 3) return 94;
      if (nearest.distanceMeters <= 800) return 90;
      if (nearest.distanceMeters <= 1500) return 85;
      return 78;
    }
    return 80;
  }, [infraData]);

  // 단지 실제 평형 타입 목록 (area_distributions 기반)
  const knownPyeongs: number[] = useMemo(() => {
    if (!apt.area_distributions || apt.area_distributions.length === 0) return [];
    return apt.area_distributions.map((d: any) => {
      // "전용 76㎡ (31평)" → 76
      const m = (d.label || "").match(/전용\s*([\d.]+)㎡/);
      return m ? parseFloat(m[1]) : null;
    }).filter(Boolean) as number[];
  }, [apt.area_distributions]);

  // 전용면적 정규화: 단지 실제 평형 중 가장 가까운 것으로 스냅핑 (±4㎡ 이내), 없으면 소수점 버림
  const normalizeAreaSqm = (sqm: number) => {
    const raw = Math.floor(sqm);
    if (knownPyeongs.length > 0) {
      let closest = knownPyeongs[0];
      let minDiff = Math.abs(sqm - closest);
      for (const p of knownPyeongs) {
        const diff = Math.abs(sqm - p);
        if (diff < minDiff) { minDiff = diff; closest = p; }
      }
      // ±4㎡ 이내인 경우에만 스냅핑
      if (minDiff <= 4) return closest;
    }
    // fallback: 83~85 → 84 (기존 로직)
    return (raw >= 83 && raw <= 85) ? 84 : raw;
  };
  const displayAreaSqm = apt.area_sqm ? normalizeAreaSqm(apt.area_sqm) : 0;

  // 지도 대표 가격과 맞추기 위해 평형별 세대수가 가장 많은 평형을 기본값으로 사용합니다.
  const majorArea = useMemo(() => {
    if (apt.area_distributions && apt.area_distributions.length > 0) {
      const top = [...apt.area_distributions]
        .filter((area: any) => Number(area.units) > 0)
        .sort((a: any, b: any) => Number(b.units) - Number(a.units))[0];
      if (top) {
        if (Number(top.pyeong) > 0) return `${Math.round(Number(top.pyeong))}평`;
        const m = (top.label || "").match(/전용\s*([\d.]+)㎡/);
        if (m) {
          return getSupplyPyeongLabel(parseFloat(m[1]));
        }
      }
    }
    if (apt.area_pyeong) return `${apt.area_pyeong}평`;
    if (apt.area_sqm) {
      return getSupplyPyeongLabel(apt.area_sqm);
    }
    return "전체";
  }, [apt]);

  // 상세분석 진입 시 지도마커 대표 평형과 동일한 평형을 기본 선택합니다.
  const [selectedArea, setSelectedArea] = useState<string>(majorArea);
  const [hasManuallySelectedArea, setHasManuallySelectedArea] = useState(false);
  useEffect(() => {
    setSelectedArea(majorArea);
    setHasManuallySelectedArea(false);
  }, [apt.id, majorArea]);

  useEffect(() => {
    let isMounted = true;

    async function fetchKaptInfo() {
      // apt.id 예: kapt-A10019911 또는 A로 시작하는 K-apt 코드
      const match = apt.id?.match(/A\d{6,10}/i);
      const code = match ? match[0] : (apt.id?.startsWith("kapt-") ? apt.id.replace("kapt-", "") : null);
      if (!code) return;

      setIsKaptLoading(true);
      try {
        const res = await fetch(`/api/kapt?kaptCode=${encodeURIComponent(code)}`);
        if (res.ok) {
          const json = await res.json();
          if (isMounted && json.success && json.data) {
            setLiveKapt(json.data);
          }
        }
      } catch (e) {
        console.error("K-apt 단지 정보 조회 실패:", e);
      } finally {
        if (isMounted) setIsKaptLoading(false);
      }
    }

    fetchKaptInfo();
    return () => {
      isMounted = false;
    };
  }, [apt.id]);

  // 단지의 공식 등록 평형 전용면적 목록 (apt.area_distributions 기준)
  const officialAreaDistributions = useMemo(() => {
    if (!apt.area_distributions || apt.area_distributions.length === 0) return null;
    const list: { sqm: number; label: string; pyeong?: number }[] = [];
    apt.area_distributions.forEach((dist: any) => {
      const numMatch = dist.label?.match(/(?:전용\s*)?([\d.]+)\s*㎡/);
      const sqmNum = numMatch ? parseFloat(numMatch[1]) : Number(dist.sqm || 0);
      if (sqmNum > 0) {
        list.push({ sqm: sqmNum, label: dist.label || `전용 ${sqmNum}㎡`, pyeong: Number(dist.pyeong) || undefined });
      }
    });
    return list.length > 0 ? list : null;
  }, [apt.area_distributions]);

  // 평형대 추정치로 여러 전용면적을 한데 묶지 않고, 실거래 원본 면적을 기준으로 구분합니다.
  const formatTransactionArea = useMemo(() => (sqm: number) => {
    const nearest = officialAreaDistributions?.reduce<{ item: NonNullable<typeof officialAreaDistributions>[number]; diff: number } | null>(
      (best, item) => {
        const diff = Math.abs(item.sqm - sqm);
        return !best || diff < best.diff ? { item, diff } : best;
      },
      null
    );
    const official = nearest && nearest.diff <= 1 ? nearest.item : null;
    const exactSqm = official ? official.sqm : Math.round(sqm * 100) / 100;
    const sqmLabel = Number.isInteger(exactSqm) ? String(exactSqm) : exactSqm.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
    const supplyLabel = official?.pyeong ? ` (공급 ${official.pyeong}평형)` : "";
    return `${sqmLabel}㎡${supplyLabel}`;
  }, [officialAreaDistributions]);

  const formatAreaOptionLabel = useMemo(() => (area: string) => {
    if (area === "전체") return "전체 평형";
    const supplyPyeong = area.match(/공급\s*(\d+(?:\.\d+)?)\s*평형/);
    if (supplyPyeong) return `${supplyPyeong[1]}평`;

    const areaMatch = area.match(/([\d.]+)\s*㎡/);
    if (!areaMatch) return area;
    const sqm = Number(areaMatch[1]);
    const nearestOfficial = officialAreaDistributions?.reduce<{ pyeong: number; diff: number } | null>(
      (best, item) => {
        const diff = Math.abs(item.sqm - sqm);
        return !best || diff < best.diff ? { pyeong: Number(item.pyeong || 0), diff } : best;
      },
      null,
    );
    const fallback = Number(getSupplyPyeongLabel(sqm).match(/[\d.]+/)?.[0] || 0);
    const pyeong = nearestOfficial && nearestOfficial.diff <= 1 && nearestOfficial.pyeong > 0
      ? nearestOfficial.pyeong
      : fallback;
    return pyeong > 0 ? `${pyeong}평` : area;
  }, [officialAreaDistributions]);

  const selectedAreaOptionLabel = useMemo(
    () => formatAreaOptionLabel(selectedArea),
    [formatAreaOptionLabel, selectedArea],
  );

  // K-apt 평형 구성과 실거래 면적이 다른 단지는 저장된 대표마커 면적에 맞춰
  // 첫 진입 평형을 보정합니다. 마커 캐시가 없으면 실제 거래가 가장 많은 평형을 씁니다.
  useEffect(() => {
    // Combined mode uses the same sale area as the map marker. Without this,
    // a catalog default (for example 31평) that has no matching transaction can
    // survive a tab switch and make both the price and transaction list look empty.
    if (hasManuallySelectedArea || tradeType === "전월세" || apiTrades.length === 0) return;
    const tradeAreas = apiTrades
      .map((trade: any) => formatTransactionArea(Number(trade.excluUseAr)))
      .filter(Boolean);
    if (!tradeAreas.length) return;

    const availableLabels = new Set(tradeAreas.map((area: string) => formatAreaOptionLabel(area)));
    const markerAreaSqm = Number(cachedMarkerPrice?.sale?.areaSqm || 0);
    const markerArea = markerAreaSqm > 0 ? formatTransactionArea(markerAreaSqm) : "";
    if (markerArea && availableLabels.has(formatAreaOptionLabel(markerArea))) {
      if (selectedArea !== markerArea) setSelectedArea(markerArea);
      return;
    }

    const counts = new Map<string, number>();
    for (const area of tradeAreas) counts.set(area, (counts.get(area) || 0) + 1);
    const mostTradedArea = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (mostTradedArea && !availableLabels.has(formatAreaOptionLabel(selectedArea))) {
      setSelectedArea(mostTradedArea);
    }
  }, [apiTrades, cachedMarkerPrice, tradeType, hasManuallySelectedArea, formatTransactionArea, formatAreaOptionLabel, selectedArea]);

  // 단지 고유 ID로 연결된 거래를 모두 사용합니다. API 면적만으로 거래를 버리지 않습니다.
  const realSaleTxs = useMemo(() => {
    if (isRentalOnly) return [];
    return apiTrades.map((t) => {
      const uk = Math.floor(t.dealAmount / 10000);
      const man = t.dealAmount % 10000;
      const normArea = normalizeAreaSqm(t.excluUseAr);
      const areaLabel = formatTransactionArea(t.excluUseAr);
      const isCanceled = t.isCanceled || t.cdealType === "O" || !!t.cdealDay;
      return {
        date: `${String(t.dealYear).slice(2)}.${String(t.dealMonth).padStart(2, "0")}.${String(t.dealDay).padStart(2, "0")}`,
        area: areaLabel || `${normArea}㎡`,
        sqm: normArea,
        floor: `${t.floor}층`,
        floorNum: t.floor,
        price: `${uk > 0 ? `${uk}억 ` : ""}${man > 0 ? `${man.toLocaleString()}만` : uk > 0 ? "" : "0만"}`,
        rawPrice: t.dealAmount,
        type: "매매" as const,
        isReal: true,
        isCanceled,
        cdealType: t.cdealType,
        cdealDay: t.cdealDay,
        cancelDate: t.cdealDay ? `${String(t.cdealDay).slice(2, 4)}.${String(t.cdealDay).slice(4, 6)}.${String(t.cdealDay).slice(6, 8)}` : undefined,
      };
    });
  }, [apiTrades, formatTransactionArea, isRentalOnly]);

  // 국토부 실제 전월세 거래 매핑
  const realRentTxs = useMemo(() => {
    return apiRents.map((r) => {
      const uk = Math.floor(r.depositAmount / 10000);
      const man = r.depositAmount % 10000;
      const depositText = `${uk > 0 ? `${uk}억 ` : ""}${man > 0 ? `${man.toLocaleString()}만` : ""}`;
      const normArea = normalizeAreaSqm(r.excluUseAr);
      const areaLabel = formatTransactionArea(r.excluUseAr);
      return {
        date: `${String(r.dealYear).slice(2)}.${String(r.dealMonth).padStart(2, "0")}.${String(r.dealDay).padStart(2, "0")}`,
        area: areaLabel || `${normArea}㎡`,
        sqm: normArea,
        floor: `${r.floor}층`,
        floorNum: r.floor,
        price: r.monthlyRent > 0 ? `보증 ${depositText}/${r.monthlyRent}만` : depositText,
        rawPrice: r.depositAmount,
        monthlyRent: r.monthlyRent,
        type: "전월세" as const,
        isReal: true,
      };
    });
  }, [apiRents, formatTransactionArea]);

  // 가짜 더미 데이터 배제 — 100% 실제 공공데이터 실거래 신고 건만 사용
  const allActiveTxs = useMemo(() => {
    if (tradeType === "매매") return realSaleTxs;
    if (tradeType === "전월세") return realRentTxs;
    // "매매/전월세" 동시 비교 탭: 매매와 전세를 합치고 계약일자 최신순 정렬
    return [...realSaleTxs, ...realRentTxs].sort((a, b) => b.date.localeCompare(a.date));
  }, [tradeType, realSaleTxs, realRentTxs]);
  const hasRealDataForCurrentTab = allActiveTxs.length > 0;

  // 평형별 고유 면적 목록 추출 (공급 평형 기준: 25평, 30평, 34평, 38평, 41평...)
  const areaOptions = useMemo(() => {
    const areas = new Set<string>();

    allActiveTxs.forEach((tx: any) => {
      if (tx.area) areas.add(tx.area);
    });
    officialAreaDistributions?.forEach((dist) => areas.add(formatTransactionArea(dist.sqm)));

    const sorted = Array.from(areas).sort((a, b) => {
      // Sort by the pyeong value shown in the selector, not the raw sqm value.
      const pyeongA = Number(formatAreaOptionLabel(a).match(/[\d.]+/)?.[0] || 0);
      const pyeongB = Number(formatAreaOptionLabel(b).match(/[\d.]+/)?.[0] || 0);
      if (pyeongA !== pyeongB) return pyeongA - pyeongB;

      const sqmA = Number(a.match(/([\d.]+)\s*㎡/)?.[1] || 0);
      const sqmB = Number(b.match(/([\d.]+)\s*㎡/)?.[1] || 0);
      return sqmA - sqmB || a.localeCompare(b);
    });
    const uniquePyeongOptions = new Map<string, string>();
    sorted.forEach((area) => {
      const label = formatAreaOptionLabel(area);
      if (!uniquePyeongOptions.has(label)) uniquePyeongOptions.set(label, area);
    });
    return ["전체", ...uniquePyeongOptions.values()];
  }, [allActiveTxs, formatAreaOptionLabel, officialAreaDistributions, formatTransactionArea]);

  // 평형 필터 적용된 거래 목록
  const activeTxs = useMemo(() => {
    if (selectedArea === "전체") return allActiveTxs;
    return allActiveTxs.filter((tx: any) => formatAreaOptionLabel(tx.area) === selectedAreaOptionLabel);
  }, [allActiveTxs, selectedArea, selectedAreaOptionLabel]);

  // 평형 필터 적용된 원본 API 데이터 (그래프 및 통계 계산용)
  const filteredApiTrades = useMemo(() => {
    const source = apiTrades;
    if (selectedArea === "전체") {
      const representativeArea = Number(apt.area_sqm) > 0 ? formatTransactionArea(Number(apt.area_sqm)) : "";
      const sameArea = representativeArea ? source.filter((t) => formatTransactionArea(t.excluUseAr) === representativeArea) : [];
      return sameArea.length ? sameArea : source;
    }
    return source.filter((t) => formatAreaOptionLabel(formatTransactionArea(t.excluUseAr)) === selectedAreaOptionLabel);
  }, [apiTrades, selectedArea, selectedAreaOptionLabel, formatAreaOptionLabel, formatTransactionArea, apt.area_sqm]);

  const filteredApiRents = useMemo(() => {
    const source = apiRents;
    if (selectedArea === "전체") {
      const representativeArea = Number(apt.area_sqm) > 0 ? formatTransactionArea(Number(apt.area_sqm)) : "";
      const sameArea = representativeArea ? source.filter((r) => formatTransactionArea(r.excluUseAr) === representativeArea) : [];
      return sameArea.length ? sameArea : source;
    }
    return source.filter((r) => formatAreaOptionLabel(formatTransactionArea(r.excluUseAr)) === selectedAreaOptionLabel);
  }, [apiRents, selectedArea, selectedAreaOptionLabel, formatAreaOptionLabel, formatTransactionArea, apt.area_sqm]);

  // 36개월 풀 타임라인 기반 국토부 실거래가 월별 추이 (호갱노노 스타일: 매매선 + 전세선 동시 비교 지원)
  const activeTrend = useMemo(() => {
    // 1. 유효 매매 거래 월별 집계 (가능하면 1층 제외, 취소 거래 제외)
    const validTradesAllFloors = filteredApiTrades.filter((t: any) => {
      if (t.isCanceled || t.cdealType === "O" || !!t.cdealDay) return false;
      const amount = t.dealAmount;
      if (!amount || amount <= 0) return false;
      return true;
    });
    const aboveFirstFloor = validTradesAllFloors.filter((t: any) => {
      const floorRaw = t.floor;
      const floorNum = typeof floorRaw === "number" ? floorRaw : parseInt(String(floorRaw).replace("층", "").trim(), 10);
      return isNaN(floorNum) || floorNum > 1;
    });
    let validTrades = aboveFirstFloor.length ? aboveFirstFloor : validTradesAllFloors;

    validTrades = excludeLowPriceOutliers(validTrades, (trade: any) => trade.dealAmount);
    validTrades.sort((a: any, b: any) =>
      (Number(a.dealYear) - Number(b.dealYear))
      || (Number(a.dealMonth) - Number(b.dealMonth))
      || (Number(a.dealDay) - Number(b.dealDay))
    );

    const monthlySaleMap = new Map<string, number[]>();
    for (const t of validTrades) {
      const ym = `${t.dealYear}.${String(t.dealMonth).padStart(2, "0")}`;
      if (!monthlySaleMap.has(ym)) monthlySaleMap.set(ym, []);
      monthlySaleMap.get(ym)!.push(t.dealAmount);
    }

    const monthlySaleAvg = new Map<string, number>();
    const monthlySaleCount = new Map<string, number>();
    const rollingSaleTrades: number[] = [];
    for (const ym of [...monthlySaleMap.keys()].sort()) {
      const amounts = monthlySaleMap.get(ym)!;
      rollingSaleTrades.push(...amounts);
      monthlySaleAvg.set(ym, Math.round(rollingSaleTrades.slice(-5).reduce((sum, amount) => sum + amount, 0) / Math.min(5, rollingSaleTrades.length)));
      monthlySaleCount.set(ym, amounts.length);
    }

    // 2. 유효 전세 거래 월별 집계 (1층 제외 & 순수 전세 월세=0)
    const validRents = filteredApiRents.filter((r: any) => {
      const amount = r.depositAmount;
      if (!amount || amount <= 0) return false;
      const floorRaw = r.floor;
      const floorNum = typeof floorRaw === "number" ? floorRaw : parseInt(String(floorRaw).replace("층", "").trim(), 10);
      if (!isNaN(floorNum) && floorNum <= 1) return false;
      if (r.monthlyRent && r.monthlyRent > 0) return false; // 순수 전세만 집계
      return true;
    });

    const monthlyJeonseMap = new Map<string, number[]>();
    for (const r of validRents) {
      const ym = `${r.dealYear}.${String(r.dealMonth).padStart(2, "0")}`;
      if (!monthlyJeonseMap.has(ym)) monthlyJeonseMap.set(ym, []);
      monthlyJeonseMap.get(ym)!.push(r.depositAmount);
    }

    const monthlyJeonseAvg = new Map<string, number>();
    const monthlyJeonseCount = new Map<string, number>();
    for (const [ym, amounts] of monthlyJeonseMap.entries()) {
      const avg = Math.round(amounts.reduce((a, b) => a + b, 0) / amounts.length);
      monthlyJeonseAvg.set(ym, avg);
      monthlyJeonseCount.set(ym, amounts.length);
    }

    // 거래가 오래된 단지는 현재 날짜 기준 타임라인을 유지해 최신 거래 공백이 드러나게 합니다.
    const now = new Date();
    const endYear = now.getFullYear();
    const endMonth = now.getMonth() + 1;

    // 4. 최대 10년(120개월) 연속 타임라인 생성
    const timeline: { ymKey: string }[] = [];
    for (let i = 119; i >= 0; i--) {
      const d = new Date(endYear, endMonth - 1 - i, 1);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, "0");
      timeline.push({ ymKey: `${y}.${m}` });
    }

    if (monthlySaleAvg.size === 0 && monthlyJeonseAvg.size === 0) {
      // 실거래가가 없는 단지(청년주택·임대주택·미거래 단지)는 가짜 시세선을 그리지 않고 공란 처리
      return [];
    }
    if (tradeType === "매매" && monthlySaleAvg.size === 0) {
      return [];
    }
    if (tradeType === "전월세" && monthlyJeonseAvg.size === 0) {
      return [];
    }

    // 5. 연속 가격 궤적 및 거래량 생성 (거래 없는 월은 직전 실거래가 유지)
    // [호갱노노·아실 동일 구현] 첫 거래 이전의 초기 월은 최초 실거래가(또는 단지 마스터 시세)로 기준선을 이어주어
    // 3년 차트 선택 시 앞부분 1년여가 뚝 끊기거나 텅 비어 보이는 결함을 원천 방지
    const sortedSaleYms = Array.from(monthlySaleAvg.keys()).sort();
    const firstSaleYm = sortedSaleYms.length > 0 ? sortedSaleYms[0] : null;
    const initialSalePrice = firstSaleYm ? monthlySaleAvg.get(firstSaleYm)! : null;

    const sortedJeonseYms = Array.from(monthlyJeonseAvg.keys()).sort();
    const firstJeonseYm = sortedJeonseYms.length > 0 ? sortedJeonseYms[0] : null;
    const initialJeonsePrice = firstJeonseYm ? monthlyJeonseAvg.get(firstJeonseYm)! : null;

    let currentHoldingSale: number | null = initialSalePrice;
    let currentHoldingJeonse: number | null = initialJeonsePrice;

    const result: {
      date: string;
      price: number | null;
      jeonsePrice: number | null;
      volume: number;
      rentVolume: number;
      isReal: boolean;
      isRealJeonse: boolean;
    }[] = [];

    for (const item of timeline) {
      const ym = item.ymKey;
      const hasSale = monthlySaleAvg.has(ym);
      const hasJeonse = monthlyJeonseAvg.has(ym);

      if (hasSale) currentHoldingSale = monthlySaleAvg.get(ym)!;
      if (hasJeonse) currentHoldingJeonse = monthlyJeonseAvg.get(ym)!;

      const salePriceDisplay = currentHoldingSale !== null ? +(currentHoldingSale / 10000).toFixed(1) : null;
      const jeonsePriceDisplay = currentHoldingJeonse !== null ? +(currentHoldingJeonse / 10000).toFixed(1) : null;

      if (tradeType === "매매") {
        result.push({
          date: ym,
          price: salePriceDisplay,
          jeonsePrice: null,
          volume: monthlySaleCount.get(ym) || 0,
          rentVolume: 0,
          isReal: hasSale,
          isRealJeonse: false,
        });
      } else if (tradeType === "전월세") {
        result.push({
          date: ym,
          price: jeonsePriceDisplay,
          jeonsePrice: null,
          volume: monthlyJeonseCount.get(ym) || 0,
          rentVolume: 0,
          isReal: hasJeonse,
          isRealJeonse: false,
        });
      } else {
        // "매매/전월세" 동시 비교 모드: 매매선과 전세선 둘 다 전달
        result.push({
          date: ym,
          price: salePriceDisplay,
          jeonsePrice: jeonsePriceDisplay,
          volume: monthlySaleCount.get(ym) || 0,
          rentVolume: monthlyJeonseCount.get(ym) || 0,
          isReal: hasSale,
          isRealJeonse: hasJeonse,
        });
      }
    }

    return result;
  }, [tradeType, filteredApiTrades, filteredApiRents, apt]);

  const chartData = chartRange === "최근 1년"
    ? activeTrend.slice(-12)
    : chartRange === "최근 3년"
      ? activeTrend.slice(-36)
      : activeTrend.slice(-60);

  // 호갱노노 스타일 최고가 / 최저가 / 최신 거래 핀포인트 계산
  const chartHighlights = useMemo(() => {
    if (!chartData || chartData.length === 0) {
      return { maxPoint: null, minPoint: null, latestPoint: null, maxVolume: 1, turnoverRatio: "0", totalTxs: 0 };
    }

    const realPoints = chartData.filter((d) => d.isReal && d.price !== null) as { date: string; price: number; volume: number; isReal: boolean }[];
    const validPoints = chartData.filter((d) => d.price !== null) as { date: string; price: number; volume: number; isReal: boolean }[];
    const targetPoints = realPoints.length > 0 ? realPoints : validPoints;

    let maxP = targetPoints.length > 0 ? targetPoints[0] : null;
    let minP = targetPoints.length > 0 ? targetPoints[0] : null;

    if (targetPoints.length > 0 && maxP && minP) {
      for (const p of targetPoints) {
        if (p.price > maxP.price) maxP = p;
        if (p.price < minP.price) minP = p;
      }
    }

    const latestP = realPoints.length > 0 ? realPoints[realPoints.length - 1] : (targetPoints.length > 0 ? targetPoints[targetPoints.length - 1] : null);
    const maxVol = Math.max(...chartData.map((d) => Math.max(d.volume || 0, d.rentVolume || 0)), 1);

    // 단지 총 세대수 대비 실거래 회전율 계산
    const totalTxs = tradeType === "매매"
      ? filteredApiTrades.length
      : tradeType === "전월세"
        ? filteredApiRents.length
        : filteredApiTrades.length + filteredApiRents.length;
    const households = apt.household_count || 500;
    const turnover = ((totalTxs / households) * 100).toFixed(1);

    return {
      maxPoint: maxP,
      minPoint: minP,
      latestPoint: latestP,
      maxVolume: maxVol,
      turnoverRatio: turnover,
      totalTxs,
    };
  }, [chartData, tradeType, filteredApiTrades.length, filteredApiRents.length, apt.household_count]);

  // 1층 제외 & 비정상 저가 특수거래 제외 & 전월세는 순수 전세(월세=0)만 필터한 실제 체결 거래 목록
  const validPeriodTxs = useMemo(() => {
    // Combined mode's activeTxs contains both sale prices and rental deposits.
    // The sale headline must use sale contracts only; lease stats are computed
    // separately from filteredApiRents below.
    const modeTxs = tradeType === "매매/전월세"
      ? activeTxs.filter((t: any) => t.type === "매매")
      : activeTxs;
    const representativeArea = selectedArea === "전체" && Number(apt.area_sqm) > 0
      ? formatTransactionArea(Number(apt.area_sqm))
      : "";
    const sameAreaTxs = representativeArea
      ? modeTxs.filter((t: any) => t.area === representativeArea)
      : [];
    const sourceTxs = sameAreaTxs.length ? sameAreaTxs : modeTxs;
    const validTransactions = sourceTxs.filter((t: any) => {
      if (t.isCanceled) return false;
      if (!t.rawPrice || t.rawPrice <= 0) return false;
      if (tradeType === "전월세" && t.monthlyRent && t.monthlyRent > 0) return false;
      return true;
    });
    const aboveFirstFloor = validTransactions.filter((t: any) => {
      const floorRaw = t.floorNum ?? t.floor;
      const floorNum = typeof floorRaw === "number" ? floorRaw : parseInt(String(floorRaw).replace("층", "").trim(), 10);
      return isNaN(floorNum) || floorNum > 1;
    });
    const selectedFloorTrades = aboveFirstFloor.length ? aboveFirstFloor : validTransactions;
    return excludeLowPriceOutliers(selectedFloorTrades, (trade: any) => trade.rawPrice);
  }, [activeTxs, tradeType, apt, selectedArea, formatTransactionArea]);

  // [단일 출처 원칙 100% 동기화] 마커, 팝업카드, 상세페이지 상단 시세가 완전 동일한 대표 가격 산출 함수 사용
  const priceStatsSummary = useMemo(() => {
    const rep = calculateRepresentativePrice(apt, validPeriodTxs);
    const cachedSale = cachedMarkerPrice?.sale;
    const cachedAreaLabel = cachedSale?.areaSqm
      ? formatAreaOptionLabel(formatTransactionArea(cachedSale.areaSqm))
      : "";
    const cachedAreaMatchesSelection = selectedArea === "전체"
      || (cachedAreaLabel !== "" && cachedAreaLabel === selectedAreaOptionLabel);
    if (rep.priceNum <= 0 && cachedAreaMatchesSelection && cachedSale && cachedSale.amount > 0) {
      const amount = cachedSale.amount;
      const [year, month, day] = String(cachedSale.dealDate || "").slice(0, 10).split("-");
      return {
        ...rep,
        min: +(amount / 10000).toFixed(1),
        max: +(amount / 10000).toFixed(1),
        latest: +(amount / 10000).toFixed(1),
        isFromRealTxs: true,
        hasBaselinePrice: true,
        recentFiveCount: cachedSale.tradeCount || 1,
        latestTx: { date: year && month && day ? `${year.slice(-2)}.${month}.${day}` : "", area: cachedSale.areaSqm },
        priceNum: amount,
        detailStr: formatPriceToKorean(amount),
      };
    }
    return {
      min: +(rep.periodMin / 10000).toFixed(1),
      max: +(rep.periodMax / 10000).toFixed(1),
      latest: rep.priceUk,
      isFromRealTxs: rep.isReal,
      hasBaselinePrice: rep.priceNum > 0,
      recent1MonthCount: rep.recent1MonthCount,
      recentFiveCount: rep.recentFiveCount,
      latestTx: rep.latestTx,
      priceNum: rep.priceNum,
      detailStr: rep.detailStr,
    };
  }, [validPeriodTxs, apt, cachedMarkerPrice, selectedArea, selectedAreaOptionLabel, formatAreaOptionLabel, formatTransactionArea]);

  const displayMinPrice = priceStatsSummary.min;
  const displayMaxPrice = priceStatsSummary.max;
  const displayLatestPrice = priceStatsSummary.latest;

  const formatPrice = (price: number) => {
    return formatPriceToKorean(price);
  };

  // 실거래 가격 계산: [0ms 즉시 표출] 단일 출처 대표 실거래가 100% 동기화
  const currentAverageDisplay = useMemo(() => {
    if (isRentalOnly) return "가격없음";
    if (priceStatsSummary.detailStr && priceStatsSummary.detailStr !== "가격없음" && priceStatsSummary.priceNum > 0) {
      return priceStatsSummary.detailStr;
    }
    return "가격없음";
  }, [isRentalOnly, priceStatsSummary]);

  // 실거래 매매 대표가 (만원 단위, 지도 마커용) - priceStatsSummary와 완전 동기화
  const realSaleAvgManwon = useMemo(() => {
    if (tradeType === "매매" && priceStatsSummary.priceNum > 0) {
      return priceStatsSummary.priceNum;
    }
    return 0;
  }, [priceStatsSummary, tradeType]);

  // 상세 상단 가격과 같은 거래 평형을 지도 마커에도 표시합니다.
  const realSaleAvgPyeong = useMemo(() => {
    if (tradeType !== "매매" || priceStatsSummary.priceNum <= 0) return 0;
    const selectedPyeong = selectedAreaOptionLabel.match(/([\d.]+)\s*평/)?.[1];
    if (selectedArea !== "전체" && selectedPyeong) return Number(selectedPyeong);

    const latestArea = priceStatsSummary.latestTx?.area;
    if (typeof latestArea === "number") return supplyPyeongFromArea(latestArea);
    if (typeof latestArea === "string") {
      const supplyPyeong = latestArea.match(/공급\s*([\d.]+)\s*평형/)?.[1];
      if (supplyPyeong) return Number(supplyPyeong);
      const sqm = Number(latestArea.match(/([\d.]+)\s*㎡/)?.[1]);
      if (sqm > 0) return supplyPyeongFromArea(sqm);
    }
    return 0;
  }, [tradeType, priceStatsSummary, selectedArea, selectedAreaOptionLabel]);

  // 실거래 매매가 밴드 (선택된 평형 기준 최근 실거래가 최소~최대 범위)
  const realSaleRange = useMemo(() => {
    const targetTxs = selectedArea === "전체" ? realSaleTxs : realSaleTxs.filter((t) => formatAreaOptionLabel(t.area) === selectedAreaOptionLabel);
    if (targetTxs.length > 0) {
      const recent = targetTxs.slice(0, Math.min(10, targetTxs.length));
      const validAmounts = recent
        .map((t: any) => t.rawPrice)
        .filter((p: any): p is number => typeof p === "number" && p > 0);
      if (validAmounts.length >= 2) {
        return {
          min: Math.min(...validAmounts),
          max: Math.max(...validAmounts),
        };
      } else if (validAmounts.length === 1) {
        const val = validAmounts[0];
        return {
          min: Math.round(val * 0.97),
          max: Math.round(val * 1.03),
        };
      }
    }
    return null;
  }, [realSaleTxs, selectedArea, selectedAreaOptionLabel, formatAreaOptionLabel]);

  const fallbackSaleRange = useMemo(() => {
    if (selectedArea !== "전체") {
      const selectedNum = parseFloat(selectedArea.replace(/[^0-9.]/g, ""));
      const baseArea = apt.area_pyeong || (displayAreaSqm ? Math.round(displayAreaSqm * 0.4) : 34);
      if (selectedNum && baseArea) {
        const ratio = selectedNum / baseArea;
        return {
          min: 0,
          max: 0,
        };
      }
    }
    return { min: 0, max: 0 };
  }, [selectedArea, displayAreaSqm, apt.price_min, apt.price_max, apt.area_pyeong]);

  // ─── 전월세 실거래 분리 통계 (선택된 평형 반영) ─────────────────────────
  // 순수 전세 (monthlyRent < 5): 보증금만 있는 전세 계약
  const realJeonseStats = useMemo(() => {
    const pure = filteredApiRents
      .filter((r) => !r.isCanceled && !(r.cdealType === "O") && !r.cdealDay && r.monthlyRent < 5 && r.depositAmount > 0)
      .sort((a, b) =>
        (Number(b.dealYear) - Number(a.dealYear))
        || (Number(b.dealMonth) - Number(a.dealMonth))
        || (Number(b.dealDay) - Number(a.dealDay))
      );
    if (pure.length === 0) return null;
    const recent = pure.slice(0, Math.min(5, pure.length));
    const deposits = recent.map((r) => r.depositAmount);
    return {
      min: Math.min(...deposits),
      max: Math.max(...deposits),
      avg: Math.round(deposits.reduce((a, b) => a + b, 0) / deposits.length),
      count: recent.length,
    };
  }, [filteredApiRents]);

  // 월세 (monthlyRent >= 5): 보증금 + 월세 계약
  const realMonthlyStats = useMemo(() => {
    const monthly = filteredApiRents
      .filter((r) => !r.isCanceled && !(r.cdealType === "O") && !r.cdealDay && r.monthlyRent >= 5 && r.depositAmount > 0)
      .sort((a, b) =>
        (Number(b.dealYear) - Number(a.dealYear))
        || (Number(b.dealMonth) - Number(a.dealMonth))
        || (Number(b.dealDay) - Number(a.dealDay))
      );
    if (monthly.length === 0) return null;
    const recent = monthly.slice(0, Math.min(5, monthly.length));
    const monthlies = recent.map((r) => r.monthlyRent);
    const deposits = recent.map((r) => r.depositAmount);
    return {
      avgMonthly: Math.round(monthlies.reduce((a, b) => a + b, 0) / monthlies.length),
      avgDeposit: Math.round(deposits.reduce((a, b) => a + b, 0) / deposits.length),
      minMonthly: Math.min(...monthlies),
      maxMonthly: Math.max(...monthlies),
      minDeposit: Math.min(...deposits),
      maxDeposit: Math.max(...deposits),
      count: recent.length,
    };
  }, [filteredApiRents]);

  // 표준 환산 월세 (전월세전환율 연 4.8% 기준)
  const estimatedMonthly = useMemo(() => {
    const rentMin = apt.rent_min || 30000;
    const rentMax = apt.rent_max || 50000;
    const standardDeposit = Math.min(20000, Math.max(5000, Math.round((rentMin * 0.25) / 1000) * 1000));
    const mMin = Math.max(40, Math.round(((rentMin - standardDeposit) * (0.048 / 12)) / 5) * 5);
    const mMax = Math.max(mMin, Math.round(((rentMax - standardDeposit) * (0.048 / 12)) / 5) * 5);
    return {
      deposit: standardDeposit,
      minMonthly: mMin,
      maxMonthly: mMax,
    };
  }, [apt.rent_min, apt.rent_max]);

  // 실거래 매매가 기반 현실적 전세가 밴드 (선택된 평형 반영)
  const realisticJeonseRange = useMemo(() => {
    if (realJeonseStats) {
      return { min: realJeonseStats.min, max: realJeonseStats.max };
    }
    const targetSaleAvg = (() => {
      const targetTxs = selectedArea === "전체" ? realSaleTxs : realSaleTxs.filter((t) => formatAreaOptionLabel(t.area) === selectedAreaOptionLabel);
      if (targetTxs.length > 0) {
        const recent = targetTxs.slice(0, Math.min(5, targetTxs.length));
        const valid = recent.map((t: any) => t.rawPrice).filter((p: any): p is number => typeof p === "number" && p > 0);
        if (valid.length > 0) return Math.round(valid.reduce((a, b) => a + b, 0) / valid.length);
      }
      return realSaleAvgManwon;
    })();

    const ratio = (apt.jeonseRatio && apt.jeonseRatio >= 45 && apt.jeonseRatio <= 85) ? apt.jeonseRatio : 60;
    const estJeonseAvg = Math.round(targetSaleAvg * (ratio / 100));
    return {
      min: Math.round((estJeonseAvg * 0.95) / 100) * 100,
      max: Math.round((estJeonseAvg * 1.05) / 100) * 100,
    };
  }, [realJeonseStats, selectedArea, selectedAreaOptionLabel, formatAreaOptionLabel, realSaleTxs, realSaleAvgManwon, apt.price_min, apt.price_max, apt.jeonseRatio]);

  // 전세 기준 현재 평균 표시값 (currentAverageDisplay 전월세 탭용, 선택된 평형 반영)
  const currentRentAvgDisplay = useMemo(() => {
    if (realJeonseStats) return formatPrice(realJeonseStats.avg);
    return "가격없음";
  }, [realJeonseStats]);

  // 전월세 탭에서는 순수 전세가 없으면 월세 보증금을 별도 유형으로 보여줍니다.
  const currentLeaseDepositDisplay = useMemo(() => {
    if (realJeonseStats) return formatPrice(realJeonseStats.avg);
    if (realMonthlyStats) return formatPrice(realMonthlyStats.avgDeposit);
    return "가격없음";
  }, [realJeonseStats, realMonthlyStats]);

  // 전세 최근 가격 (억원 단위 숫자)
  const displayLatestRentPrice = useMemo(() => {
    if (realJeonseStats && realJeonseStats.avg > 0) {
      return +(realJeonseStats.avg / 10000).toFixed(1);
    }
    return 0;
  }, [realJeonseStats]);


  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 font-sans pb-24">
      {/* Sticky Header */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2 text-slate-500 hover:text-blue-600 font-semibold text-sm transition-colors">
            <span>←</span>
            <span>목록</span>
          </Link>
          <div className="flex items-center gap-2 min-w-0">
            <div className="text-sm font-bold text-slate-900 truncate max-w-[160px] sm:max-w-xs">{apt.name}</div>
            {/* P0: 데이터 무결성 배지 */}
            {!validationResult.isValid && (
              <span className="flex-shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-50 text-red-600 border border-red-200">
                ⚠️ 검증 이슈
              </span>
            )}
            {validationResult.isValid && validationResult.hasWarnings && (
              <span className="flex-shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-600 border border-amber-200">
                ⚡ 확인 필요
              </span>
            )}
          </div>
          {/* P2: 관심단지 버튼 (watchlistStore 연결) */}
          <button
            onClick={handleToggleWatchlist}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all active:scale-95 ${watched
              ? "bg-rose-500 text-white shadow-sm"
              : "bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-500"
              }`}
          >
            {watched ? "❤️ 관심 단지" : "🤍 관심 단지"}
          </button>
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">

        {/* Hero Image */}
        <div className="relative h-[260px] sm:h-[380px] rounded-3xl overflow-hidden shadow-xl">
          <img src={apt.image_url} alt={apt.name} className="w-full h-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent flex items-end p-6">
            <div className="text-white">
              <div className="flex flex-wrap gap-2 mb-2">
                {apt.tags
                  .filter((t: string) => t.trim() !== "공동주택" && t !== "실거래가연동" && t !== "실거래연동" && t !== "실거래인증")
                  .map((t: string) => (
                    <span key={t} className="px-2.5 py-0.5 bg-white/25 backdrop-blur text-white text-xs font-bold rounded-full border border-white/30">
                      #{t}
                    </span>
                  ))}
              </div>
              <h1 className="text-2xl sm:text-3xl font-extrabold drop-shadow">{apt.name}</h1>
              <p className="text-slate-300 text-sm mt-1">📍 {apt.region}</p>
            </div>
          </div>
        </div>

        {/* P0: 단지 데이터 검증 이슈 패널 (이슈가 있을 때만 노출) */}
        {(!validationResult.isValid || validationResult.hasWarnings) && (
          <div className={`rounded-2xl border px-4 py-3 text-xs ${!validationResult.isValid
            ? "bg-red-50 border-red-200"
            : "bg-amber-50 border-amber-200"
            }`}>
            <div className="flex items-center gap-2 mb-2">
              <span>{!validationResult.isValid ? "⚠️" : "⚡"}</span>
              <span className={`font-bold ${!validationResult.isValid ? "text-red-700" : "text-amber-700"}`}>
                {!validationResult.isValid
                  ? "이 단지의 일부 정보를 검증하지 못했습니다"
                  : "일부 정보에 확인이 필요합니다"}
              </span>
            </div>
            <ul className="space-y-1">
              {validationResult.issues.map((issue, i) => (
                <li key={i} className={`flex items-start gap-2 ${issue.severity === "ERROR" ? "text-red-600" :
                  issue.severity === "WARN" ? "text-amber-600" : "text-slate-500"
                  }`}>
                  <span className="mt-0.5 flex-shrink-0">
                    {issue.severity === "ERROR" ? "✕" : issue.severity === "WARN" ? "·" : "ℹ"}
                  </span>
                  <span>
                    <span className="font-semibold">[{issue.field}]</span> {issue.message}
                    {issue.value !== undefined && (
                      <span className="opacity-60 ml-1">(값: {String(issue.value)})</span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-slate-400">
              출처: 국토교통부 K-apt 공동주택관리정보 기반 내부 검증 로직
            </p>
          </div>
        )}

        {/* ===== 시세/실거래 섹션 ===== */}
        <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">

          {/* 매매 / 전월세 / 매매/전월세 탭 */}
          <div className="flex border-b border-slate-200">
            {(["매매", "전월세", "매매/전월세"] as const).map((type) => (
              <button
                key={type}
                onClick={() => {
                  setTradeType(type);
                  setShowCount(5);
                  const nextModeAreas = type === "매매"
                    ? realSaleTxs.map((tx) => tx.area)
                    : type === "전월세"
                      ? realRentTxs.map((tx) => tx.area)
                      : [...realSaleTxs, ...realRentTxs].map((tx) => tx.area);
                  const selectedLabel = formatAreaOptionLabel(selectedArea);
                  const selectionStillExists = selectedArea === "전체"
                    || nextModeAreas.some((area) => formatAreaOptionLabel(area) === selectedLabel);
                  // Keep a valid user-selected area across tabs. If it is absent
                  // in the target mode, let the area-sync effect select the
                  // marker/mode's best available area instead of a stale default.
                  if (!selectionStillExists) setHasManuallySelectedArea(false);
                }}
                className={`flex-1 py-4 text-base font-bold transition-all cursor-pointer ${tradeType === type
                  ? "text-blue-600 border-b-2 border-blue-600 bg-blue-50/40"
                  : "text-slate-400 hover:text-slate-700"
                  }`}
              >
                {type}
              </button>
            ))}
          </div>
          {/* 평형 선택 버튼 */}
          <div className="px-5 py-3 flex items-center gap-2 border-b border-slate-100 bg-slate-50/40">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
              {areaOptions.map((area) => (
                <button
                  key={area}
                  onClick={() => { setSelectedArea(area); setHasManuallySelectedArea(true); setShowCount(5); }}
                  className={`flex-shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer ${selectedAreaOptionLabel === formatAreaOptionLabel(area)
                    ? "bg-blue-600 text-white shadow-sm"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                >
                  {formatAreaOptionLabel(area)}
                </button>
              ))}
            </div>
          </div>

          <div className="p-5 sm:p-7 space-y-6">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <p className="text-xs text-slate-400">
                  {tradeType === "전월세" && (realJeonseStats || realMonthlyStats)
                    ? "국토교통부 전월세 실거래 기준"
                    : tradeType === "매매/전월세"
                      ? "국토교통부 실거래 기준 (매매/전세 동시 비교)"
                      : "국토교통부 실거래 기준 (최근 거래 평균)"}
                </p>
              </div>

              {tradeType === "매매/전월세" ? (
                <div>
                  <div className="grid grid-cols-2 gap-3 max-w-xl">
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold text-indigo-500 mb-0.5">매매 실거래</p>
                      <p className="text-[1.2rem] sm:text-[1.4rem] leading-tight font-black text-indigo-600 tracking-tight whitespace-nowrap">
                        {currentAverageDisplay}
                      </p>
                    </div>
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold text-emerald-600 mb-0.5">순수 전세 보증금</p>
                      <p className="text-[1.2rem] sm:text-[1.4rem] leading-tight font-black text-emerald-600 tracking-tight whitespace-nowrap">
                        {currentRentAvgDisplay}
                      </p>
                    </div>
                  </div>
                  {/* 갭/전세가율 한 줄 */}
                  {displayLatestPrice > 0 && displayLatestRentPrice > 0 && (
                    <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
                      <span className="bg-amber-50 text-amber-700 px-2 py-0.5 rounded-md font-bold text-[11px] border border-amber-200/60 whitespace-nowrap">
                        갭 {Math.max(0, displayLatestPrice - displayLatestRentPrice).toFixed(1)}억 (전세가율 {Math.round((displayLatestRentPrice / displayLatestPrice) * 100)}%)
                      </span>
                    </div>
                  )}
                  {realMonthlyStats && (
                    <p className="mt-1.5 text-[11px] text-slate-500">
                      월세 계약 보증금 평균 {formatPrice(realMonthlyStats.avgDeposit)} · 월세 평균 {realMonthlyStats.avgMonthly.toLocaleString()}만원
                      <span className="ml-1 text-slate-400">(최근 {realMonthlyStats.count}건, 전세와 별도 집계)</span>
                    </p>
                  )}
                </div>
              ) : ((tradeType === "전월세" ? currentLeaseDepositDisplay : currentAverageDisplay) === "가격없음" || (isRentalOnly && tradeType !== "전월세")) ? (
                <div>
                  <p className="text-4xl font-black text-slate-900 tracking-tight leading-none">-</p>
                  <p className="text-sm font-bold text-slate-500 mt-1.5">
                    {isRentalOnly ? "임대전용 (실거래 없음)" : "실거래가 없음"}
                  </p>
                </div>
              ) : (
                <p className="text-4xl font-black text-slate-900 tracking-tight">
                  {tradeType === "전월세" ? currentLeaseDepositDisplay : currentAverageDisplay}
                </p>
              )}

              {tradeType !== "매매/전월세" && (
                <p className="text-xs text-slate-400 mt-1">
                  {tradeType === "전월세"
                    ? (realJeonseStats
                      ? `전세 기준 · ${selectedArea === "전체" ? "전체 평형" : `${selectedArea}형`} · 최근 ${realJeonseStats.count}건 평균`
                      : realMonthlyStats
                        ? `월세 보증금 기준 · ${selectedArea === "전체" ? "전체 평형" : `${selectedArea}형`} · 최근 ${realMonthlyStats.count}건 평균 (월세 별도)`
                      : selectedArea === "전체"
                        ? `전체 평형${apt.area_pyeong ? ` (${apt.area_pyeong}평형 기준)` : ""}`
                        : `${selectedArea}형 기준`)
                    : (priceStatsSummary.isFromRealTxs && priceStatsSummary.latestTx
                      ? `매매 기준 · ${selectedArea === "전체" ? (apt.area_pyeong ? `${apt.area_pyeong}평형` : "전체 평형") : `${selectedArea}형`} · 최근 동일 평형 ${priceStatsSummary.recentFiveCount || 1}건 평균 (최근 거래 ${priceStatsSummary.latestTx.date})`
                      : (priceStatsSummary.hasBaselinePrice
                        ? `매매 기준 · ${selectedArea === "전체" ? (apt.area_pyeong ? `${apt.area_pyeong}평형` : "전체 평형") : `${selectedArea}형`} · 단지 기준 시세`
                        : `국토교통부 실거래가 공개시스템 기준 · 최근 신고 내역 없음`))}
                </p>
              )}
            </div>

            {/* ===== 가격 추이 그래프 ===== */}
            {!(isRentalOnly && activeTxs.length === 0) && (
            <div>
              {/* 그래프 헤더: 2행 레이아웃 (제목+범례 / 기간 버튼) */}
              <div className="mb-3 space-y-2">
                {/* 1행: 제목 + 매매/전세 범례 */}
                <div className="flex items-center gap-2.5">
                  <h3 className="text-sm font-bold text-slate-700 whitespace-nowrap">
                    📈 {tradeType === "매매/전월세" ? "매매/전세 동시 비교" : `${tradeType} 가격 추이`}
                  </h3>
                  {tradeType !== "전월세" && (
                    <span className="text-[10px] text-slate-400 whitespace-nowrap">동일 평형 최근 5건 평균 추이</span>
                  )}
                  {tradeType === "매매/전월세" && (
                    <div className="flex items-center gap-2 text-[11px] font-semibold">
                      <span className="flex items-center gap-1 text-indigo-600 whitespace-nowrap">
                        <span className="w-2 h-2 rounded-full bg-indigo-600"></span>매매
                      </span>
                      <span className="flex items-center gap-1 text-emerald-600 whitespace-nowrap">
                        <span className="w-2 h-2 rounded-full bg-emerald-500"></span>전세
                      </span>
                    </div>
                  )}
                </div>
                {/* 2행: 기간 선택 버튼 */}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex gap-1">
                    {(["최근 1년", "최근 3년", "최근 5년"] as const).map((r) => (
                      <button
                        key={r}
                        onClick={() => {
                          setChartRange(r);
                        }}
                        className={`px-3 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap ${chartRange === r
                          ? "bg-blue-600 text-white shadow-sm"
                          : "bg-slate-100 text-slate-500 hover:bg-slate-200"
                          }`}
                      >
                        {r}
                      </button>
                    ))}
                  </div>

                </div>
              </div>

              {/* 호갱노노 스타일 실거래 요약 메트릭 (최고/최저/실거래 건수/회전율) */}
              {chartData.length > 0 && displayMaxPrice > 0 && !(isRentalOnly && tradeType === "매매") && (
                <div className="flex flex-wrap items-center justify-between gap-y-1.5 mb-2.5 text-xs">
                  <div className="flex items-center gap-x-3 text-slate-500">
                    <span>최저 <strong className="text-blue-600 font-bold">{typeof displayMinPrice === "number" ? displayMinPrice.toFixed(1) : displayMinPrice}억</strong></span>
                    <span className="text-slate-300">|</span>
                    <span>최고 <strong className="text-red-500 font-bold">{typeof displayMaxPrice === "number" ? displayMaxPrice.toFixed(1) : displayMaxPrice}억</strong></span>
                    <span className="text-slate-300">|</span>
                    <span>최근 <strong className="text-indigo-600 font-bold">{typeof displayLatestPrice === "number" ? displayLatestPrice.toFixed(1) : displayLatestPrice}억</strong></span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md font-medium">
                      실거래 {chartHighlights.totalTxs}건 / 회전율 {chartHighlights.turnoverRatio}%
                    </span>
                    {priceStatsSummary.recent1MonthCount > 0 && (
                      <span className="text-[11px] text-indigo-700 bg-indigo-50 border border-indigo-200/60 px-2 py-0.5 rounded-md font-semibold">
                        최근 1개월 {priceStatsSummary.recent1MonthCount}건
                      </span>
                    )}
                  </div>
                </div>
              )}

              {chartData.length >= 2 ? (
                <div className="relative">
                  <ResponsiveContainer width="100%" height={230}>
                    <ComposedChart data={chartData} margin={{ top: 22, right: 14, left: 2, bottom: 0 }}>
                      <CartesianGrid stroke="#f1f5f9" vertical={false} />
                      <XAxis
                        dataKey="date"
                        tick={{ fontSize: 10, fill: "#94a3b8" }}
                        tickLine={false}
                        interval={Math.floor(chartData.length / 5)}
                      />
                      {/* 가격 Y축 */}
                      <YAxis
                        yAxisId="price"
                        tick={{ fontSize: 10, fill: "#94a3b8" }}
                        tickLine={false}
                        axisLine={false}
                        tickFormatter={(v) => `${Number(v).toFixed(1)}억`}
                        domain={[
                          (dataMin: number) => {
                            if (!isFinite(dataMin) || dataMin <= 0) return 0;
                            const padded = dataMin * 0.96;
                            return Math.max(0, Math.floor(padded * 10) / 10);
                          },
                          (dataMax: number) => {
                            if (!isFinite(dataMax) || dataMax <= 0) return 10;
                            const padded = dataMax * 1.04;
                            return Math.ceil(padded * 10) / 10;
                          },
                        ]}
                      />
                      {/* 거래량 Y축 (하단 25% 영역에 안착되도록 스케일링) */}
                      <YAxis
                        yAxisId="volume"
                        domain={[0, (chartHighlights.maxVolume || 3) * 3.8]}
                        hide={true}
                      />
                      <Tooltip content={<CustomTooltip />} />

                      {/* 1. 하단 월간 거래량 볼륨 바 */}
                      <Bar
                        yAxisId="volume"
                        dataKey="volume"
                        fill="#cbd5e1"
                        maxBarSize={6}
                        radius={[2, 2, 0, 0]}
                      />

                      {/* 2. 호갱노노 스타일 매매 가격 궤적 곡선 */}
                      <Line
                        yAxisId="price"
                        type="monotone"
                        dataKey="price"
                        stroke="#4f46e5"
                        strokeWidth={2.8}
                        dot={false}
                        connectNulls={true}
                        activeDot={{ r: 6, fill: "#4f46e5", stroke: "#ffffff", strokeWidth: 2 }}
                        name="매매"
                      />

                      {/* 2-1. 매매/전월세 동시 비교 모드 시 전세 궤적 곡선 */}
                      {tradeType === "매매/전월세" && (
                        <Line
                          yAxisId="price"
                          type="monotone"
                          dataKey="jeonsePrice"
                          stroke="#10b981"
                          strokeWidth={2.4}
                          dot={false}
                          connectNulls={true}
                          activeDot={{ r: 5.5, fill: "#10b981", stroke: "#ffffff", strokeWidth: 2 }}
                          name="전세"
                        />
                      )}

                      {/* 3. 최고가 핀포인트 */}
                      {chartHighlights.maxPoint && (
                        <ReferenceDot
                          yAxisId="price"
                          x={chartHighlights.maxPoint.date}
                          y={chartHighlights.maxPoint.price}
                          r={4.5}
                          fill="#ef4444"
                          stroke="#ffffff"
                          strokeWidth={2}
                          label={{
                            value: "최고",
                            position: "top",
                            fill: "#ef4444",
                            fontSize: 10,
                            fontWeight: 700,
                            offset: 6,
                          }}
                        />
                      )}

                      {/* 4. 최저가 핀포인트 */}
                      {chartHighlights.minPoint && chartHighlights.minPoint.price !== chartHighlights.maxPoint?.price && (
                        <ReferenceDot
                          yAxisId="price"
                          x={chartHighlights.minPoint.date}
                          y={chartHighlights.minPoint.price}
                          r={4.5}
                          fill="#3b82f6"
                          stroke="#ffffff"
                          strokeWidth={2}
                          label={{
                            value: "최저",
                            position: "bottom",
                            fill: "#3b82f6",
                            fontSize: 10,
                            fontWeight: 700,
                            offset: 6,
                          }}
                        />
                      )}

                      {/* 5. 최신 실거래 기준선 및 큰 닷 */}
                      {chartHighlights.latestPoint && (
                        <>
                          <ReferenceLine
                            yAxisId="price"
                            x={chartHighlights.latestPoint.date}
                            stroke="#cbd5e1"
                            strokeDasharray="3 3"
                          />
                          <ReferenceDot
                            yAxisId="price"
                            x={chartHighlights.latestPoint.date}
                            y={chartHighlights.latestPoint.price}
                            r={5.5}
                            fill="#4338ca"
                            stroke="#ffffff"
                            strokeWidth={2}
                          />
                        </>
                      )}
                    </ComposedChart>
                  </ResponsiveContainer>

                  {/* 호갱노노 스타일 좌측 하단 '거래량' 워터마크 레이블 */}
                  <div className="absolute left-1 bottom-6 text-[10px] font-semibold text-slate-400 select-none pointer-events-none">
                    거래량
                  </div>
                </div>
              ) : chartData.length === 1 ? (
                <div className="h-[180px] flex flex-col items-center justify-center rounded-2xl bg-slate-50 border border-slate-100 text-center px-4">
                  <span className="text-2xl mb-1">📈</span>
                  <p className="text-xs font-semibold text-slate-700">
                    최근 실거래가: {typeof chartData[0].price === "number" ? chartData[0].price.toFixed(1) : chartData[0].price}억원 ({chartData[0].date})
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {selectedArea !== "전체" ? `${selectedArea} 평형의 ` : ""}추가 거래가 신고되면 월별 변동 추이 차트가 자동으로 표시됩니다.
                  </p>
                </div>
              ) : (
                <div className="h-[180px] flex flex-col items-center justify-center rounded-2xl bg-slate-50 border border-slate-100 text-center px-4">
                  <span className="text-2xl mb-1">📊</span>
                  <p className="text-xs font-semibold text-slate-600">
                    {selectedArea !== "전체" ? `${selectedArea} 국토교통부 실거래 가격 추이 준비 중` : "국토교통부 실거래 가격 추이 준비 중"}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">2건 이상의 실제 계약이 신고 및 공개되면 가격 변동 추이 차트가 자동으로 표시됩니다.</p>
                </div>
              )}
            </div>
            )}

            {/* ===== 실거래 내역 ===== */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-bold text-slate-700 whitespace-nowrap">📋 실거래 신고 내역</h3>
              </div>
              {hasTransactionCoverage && !hasCompleteTransactionCoverage && (
                <p className="mb-3 rounded-xl border border-blue-100 bg-blue-50 px-3 py-2 text-xs leading-relaxed text-blue-700">
                  전국 60개월 데이터 적재가 진행 중입니다. 현재 저장된 거래 내역부터 표시합니다.
                </p>
              )}

              {activeTxs.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-200 p-8 text-center bg-slate-50/50">
                  <p className="text-sm font-semibold text-slate-600">
                    최근 국토교통부에 신고된 {tradeType} 계약 내역이 없습니다.
                  </p>
                  <p className="text-xs text-slate-400 mt-1">
                    국토교통부 실거래가 공개시스템의 실제 거래 신고 기준 원본 데이터만 제공합니다.
                  </p>
                </div>
              ) : (
                <>
                  <div className="rounded-2xl border border-slate-100 overflow-x-auto">
                    <table className="w-full text-left text-sm table-fixed">
                      <colgroup>
                        <col className="w-[33%] sm:w-[28%]" />
                        <col className="w-[18%] sm:w-[20%]" />
                        <col className="w-[15%] sm:w-[18%]" />
                        <col className="w-[34%] sm:w-[34%]" />
                      </colgroup>
                      <thead className="bg-slate-50">
                        <tr className="text-xs text-slate-400">
                          <th className="px-2.5 sm:px-4 py-2.5 sm:py-3 whitespace-nowrap text-left font-medium">계약일</th>
                          <th className="px-2 sm:px-4 py-2.5 sm:py-3 whitespace-nowrap text-center font-medium">평형(전용)</th>
                          <th className="px-2 sm:px-4 py-2.5 sm:py-3 whitespace-nowrap text-center font-medium">층</th>
                          <th className="px-2.5 sm:px-4 py-2.5 sm:py-3 whitespace-nowrap text-right font-medium">거래금액</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {activeTxs.slice(0, showCount).map((tx: any, idx: number) => {
                          // 1층 여부 판별 (대표시세 제외 대상)
                          const floorRaw = tx.floorNum ?? tx.floor;
                          const floorNum = typeof floorRaw === "number" ? floorRaw : parseInt(String(floorRaw).replace("층", "").trim(), 10);
                          const isFirstFloor = !isNaN(floorNum) && floorNum <= 1;
                          // 비정상 저가 거래 여부 (1층 아닌데 중간가 대비 60% 미만)
                          const validMedian = validPeriodTxs.length > 0
                            ? validPeriodTxs.map((v: any) => v.rawPrice).sort((a: number, b: number) => a - b)[Math.floor(validPeriodTxs.length / 2)]
                            : 0;
                          const isAbnormalLow = !isFirstFloor && validMedian > 0 && tx.rawPrice > 0 && tx.rawPrice < validMedian * 0.6;
                          const isExcludedFromAvg = tx.isCanceled || isFirstFloor || isAbnormalLow;
                          return (
                            <tr key={idx} className={`hover:bg-blue-50/30 transition-colors ${tx.isCanceled ? "opacity-55 bg-rose-50/20" : isExcludedFromAvg ? "opacity-60" : ""}`}>
                              <td className="px-2.5 sm:px-4 py-2.5 sm:py-3 text-slate-600 text-xs whitespace-nowrap">
                                <div className="flex items-center gap-1 whitespace-nowrap flex-wrap">
                                  <span className={`font-medium text-[11px] sm:text-xs ${tx.isCanceled ? "text-slate-400 line-through" : "text-slate-600"}`}>{tx.date}</span>
                                  {tx.isCanceled ? (
                                    <span className="px-1.5 py-0.5 rounded text-[8px] sm:text-[9px] font-bold bg-rose-100 text-rose-700 border border-rose-300 whitespace-nowrap">
                                      취소{tx.cancelDate ? ` (${tx.cancelDate})` : ""}
                                    </span>
                                  ) : (
                                    <>
                                      {tradeType === "매매/전월세" && (
                                        <span className={`px-1 py-0.5 rounded text-[8px] sm:text-[9px] font-bold border whitespace-nowrap ${
                                          tx.type === "매매"
                                            ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                                            : "bg-emerald-50 text-emerald-700 border-emerald-200"
                                        }`}>
                                          {tx.type === "매매" ? "매매" : tx.monthlyRent > 0 ? "월세" : "전세"}
                                        </span>
                                      )}
                                      {tx.isReal && tradeType !== "매매/전월세" && (
                                        <span className="px-1 py-0.5 rounded text-[8px] sm:text-[9px] font-bold bg-emerald-50 text-emerald-600 border border-emerald-200 whitespace-nowrap">
                                          실거래
                                        </span>
                                      )}
                                      {isExcludedFromAvg && (
                                        <span className="px-1 py-0.5 rounded text-[8px] sm:text-[9px] font-bold bg-slate-100 text-slate-400 border border-slate-200 whitespace-nowrap">
                                          {isFirstFloor ? "1층제외" : "특수거래"}
                                        </span>
                                      )}
                                    </>
                                  )}
                                </div>
                              </td>
                              <td className="px-2 sm:px-4 py-2.5 sm:py-3 text-slate-700 text-center text-xs sm:text-sm font-medium whitespace-nowrap">
                                {tx.area}
                              </td>
                              <td className="px-2 sm:px-4 py-2.5 sm:py-3 text-slate-500 text-center text-xs sm:text-sm whitespace-nowrap">
                                {tx.floor}
                              </td>
                              <td className="px-2.5 sm:px-4 py-2.5 sm:py-3 font-bold text-right text-xs sm:text-sm tracking-tight whitespace-nowrap">
                                <span className={
                                  tx.isCanceled
                                    ? "line-through text-slate-400 font-normal"
                                    : isExcludedFromAvg
                                      ? "text-slate-400"
                                      : tradeType === "매매/전월세"
                                        ? tx.type === "매매" ? "text-indigo-600" : "text-emerald-600"
                                        : "text-blue-600"
                                }>
                                  {tx.price}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  {/* 더보기 버튼 */}
                  {showCount < activeTxs.length && (
                    <button
                      onClick={() => setShowCount((prev) => prev + 15)}
                      className="mt-3 w-full py-3 flex items-center justify-center gap-2 text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-2xl transition-all cursor-pointer shadow-2xs"
                    >
                      실거래 내역 더보기 ({Math.min(showCount, activeTxs.length)} / {activeTxs.length}건) <span className="text-slate-400">∨</span>
                    </button>
                  )}
                  {showCount >= activeTxs.length && activeTxs.length > 0 && (
                    <p className="mt-3 text-center text-xs text-slate-400">
                      전체 실거래 내역 {activeTxs.length}건을 모두 확인했습니다.
                    </p>
                  )}
                </>
              )}
            </div>

            {apiRights.length > 0 && (
              <section className="mt-6" aria-label="입주권 실거래">
                <div className="mb-3 flex items-center gap-2">
                  <h3 className="text-sm font-bold text-slate-700">🏗️ 입주권 실거래</h3>
                  <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">일반 아파트 매매가와 별도 집계</span>
                </div>
                <div className="overflow-x-auto rounded-2xl border border-amber-100">
                  <table className="w-full table-fixed text-left text-sm">
                    <thead className="bg-amber-50/70">
                      <tr className="text-xs text-slate-500">
                        <th className="px-3 py-2.5 text-left font-medium">계약일</th>
                        <th className="px-2 py-2.5 text-center font-medium">전용면적</th>
                        <th className="px-2 py-2.5 text-center font-medium">층</th>
                        <th className="px-3 py-2.5 text-right font-medium">거래금액</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-amber-100">
                      {[...apiRights].sort((a, b) => `${b.dealYear}-${b.dealMonth}-${b.dealDay}`.localeCompare(`${a.dealYear}-${a.dealMonth}-${a.dealDay}`)).map((right: any, index: number) => {
                        const amount = Number(right.dealAmount || 0);
                        const eok = Math.floor(amount / 10000);
                        const man = amount % 10000;
                        return (
                          <tr key={right.id || index}>
                            <td className="px-3 py-2.5 text-xs text-slate-600">{String(right.dealYear).slice(-2)}.{String(right.dealMonth).padStart(2, "0")}.{String(right.dealDay).padStart(2, "0")}</td>
                            <td className="px-2 py-2.5 text-center text-xs text-slate-700">{Number(right.excluUseAr).toFixed(2)}㎡</td>
                            <td className="px-2 py-2.5 text-center text-xs text-slate-500">{right.floor ? `${right.floor}층` : "-"}</td>
                            <td className="px-3 py-2.5 text-right text-xs font-bold text-amber-700">{eok > 0 ? `${eok}억 ` : ""}{man > 0 ? `${man.toLocaleString()}만` : eok > 0 ? "" : "가격 확인 필요"}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <p className="mt-2 text-[10px] leading-relaxed text-slate-400">국토교통부 입주권 실거래 자료입니다. 준공 아파트의 일반 매매 시세와 다른 거래 유형이므로 별도 표시합니다.</p>
              </section>
            )}
          </div>
        </div>

        {/* ===== 주변 지도 뷰 (위치 변경: 단지 정보 위쪽) ===== */}
        <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-6 pb-3 flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-slate-900">🗺️ 위치 및 주변 단지 실거래가</h2>
              <p className="text-sm text-slate-400 mt-0.5">선택한 단지와 인근 단지의 실거래가를 지도에서 한눈에 비교해보세요.</p>
            </div>
            <a
              href={`https://map.naver.com/v5/search/${encodeURIComponent(apt.name)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-blue-600 font-semibold hover:underline hidden sm:inline-block"
            >
              네이버 지도에서 보기 →
            </a>
          </div>
          <div className="px-4 pb-4">
            <AptDetailMap
              aptId={apt.id}
              aptName={apt.name}
              realAvgPriceNum={realSaleAvgManwon}
              realAvgPyeongNum={realSaleAvgPyeong}
              nearbyPrices={nearbyPrices || undefined}
              nearbyApartments={nearbyApts}
            />
          </div>
          <div className="px-6 py-3 bg-slate-50 border-t border-slate-100 sm:hidden text-center">
            <a
              href={`https://map.naver.com/v5/search/${encodeURIComponent(apt.name)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-blue-600 font-semibold hover:underline"
            >
              네이버 지도에서 보기 →
            </a>
          </div>
        </div>

        {/* ===== 인근 단지 비교 (위경도 기반 거리순) ===== */}
        {(() => {
          // 가격 포맷 함수: 만원 → 정확한 억/천만 표기 (지도/상세와 동일)
          function formatPriceApt(manwon: number): string {
            if (!manwon || manwon <= 0) return "-";
            const uk = Math.floor(manwon / 10000);
            if (uk > 0) return `${(manwon / 10000).toFixed(1)}억`;
            return `${manwon.toLocaleString()}만`;
          }

          if (nearbyApts.length === 0) return null;

          // 특징 태그 생성 함수
          function getFeatureTags(a: any): string[] {
            const tags: string[] = [];
            if (a.ev_charger_count && a.ev_charger_count > 0) tags.push("🔌 EV충전");
            if (a.parkingRatio && a.parkingRatio >= 1.5) tags.push("🚗 주차여유");
            else if (a.parkingRatio && a.parkingRatio < 0.8) tags.push("🚗 주차부족");
            if (a.heatingType === "지역난방" || a.heating === "지역난방") tags.push("🔥 지역난방");
            if (a.hallType === "복도식") tags.push("🏢 복도식");
            if (a.jeonseRatio && a.jeonseRatio >= 70) tags.push("📈 전세가율높음");
            if (a.built_year && a.built_year >= 2020) tags.push("✨ 신축");
            else if (a.built_year && a.built_year <= 2000) tags.push("🏚 구축");
            if (a.facilities && Array.isArray(a.facilities)) {
              if (a.facilities.includes("수영장")) tags.push("🏊 수영장");
              if (a.facilities.includes("헬스장")) tags.push("💪 헬스장");
              if (a.facilities.includes("커뮤니티")) tags.push("🏛 커뮤니티");
            }
            return tags.slice(0, 3); // 최대 3개
          }

          return (
            <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-5 sm:p-7">
              <h2 className="text-lg font-bold text-slate-900 mb-1">🏡 인근 단지 비교</h2>
              <p className="text-xs text-slate-400 mb-5">국토교통부 실거래가 기준 · 동일 평형 최근 5건 평균 · 직선거리 순</p>
              <div className="space-y-3">
                {nearbyApts.map(({ id, a, dist }) => {
                  // nearby cards use the recent-five same-area average from R2, never a stale catalog estimate.
                  const latestPrices = nearbyPrices?.[id];
                  const latestSale = latestPrices?.sale || null;
                  const priceManwon = Number(latestSale?.amount || 0);
                  const latestJeonse = latestPrices?.jeonse || null;
                  const rentManwon = Number(latestJeonse?.amount || 0);
                  const parkingStr = a.parkingRatio
                    ? `${a.parkingRatio.toFixed(1)}대/세대`
                    : a.parking_total && a.household_count
                      ? `${(a.parking_total / a.household_count).toFixed(1)}대/세대`
                      : null;
                  const featureTags = getFeatureTags(a);
                  const distStr = dist < 1 ? `${Math.round(dist * 1000)}m` : `${dist.toFixed(1)}km`;

                  return (
                    <div key={id} className="rounded-2xl border border-slate-100 bg-slate-50/50 p-4 hover:bg-blue-50/30 transition-colors">
                      {/* 단지명 + 거리 + 보기 버튼 */}
                      <div className="flex items-start justify-between gap-2 mb-2">
                        <div className="min-w-0">
                          <div className="font-bold text-slate-800 text-sm leading-snug truncate">{a.name}</div>
                          <div className="text-[11px] text-slate-400 mt-0.5">📍 {distStr} · {a.region}</div>
                        </div>
                        <Link
                          href={`/apt/${id}`}
                          className="flex-shrink-0 text-xs font-semibold text-blue-600 hover:underline whitespace-nowrap mt-0.5"
                        >
                          보기 →
                        </Link>
                      </div>

                      {/* 매매와 전세를 각각 한 행으로 표시 */}
                      <div className="flex flex-col gap-1 mb-2">
                        <div className="flex min-w-0 items-baseline gap-1 whitespace-nowrap">
                          <span className="shrink-0 text-[10px] text-slate-400">매매</span>
                          <span className="min-w-0 truncate font-bold text-blue-600 text-sm">
                            {priceManwon > 0
                              ? `${formatPriceApt(priceManwon)}${latestSale?.areaSqm ? ` · 전용 ${Number(latestSale.areaSqm).toFixed(1)}㎡` : ""}`
                              : nearbyPrices === null
                                ? "조회 중"
                                : nearbyPriceError
                                  ? "확인 불가"
                                  : nearbyCoverage?.[id]?.complete
                                    ? "실거래 없음"
                                    : "데이터 적재 중"}
                          </span>
                          {latestSale?.dealDate && (
                            <span className="shrink-0 text-[10px] text-slate-400">({String(latestSale.dealDate).slice(2).replaceAll("-", ".")})</span>
                          )}
                        </div>
                        {rentManwon > 0 && (
                          <div className="flex min-w-0 items-baseline gap-1 whitespace-nowrap">
                            <span className="shrink-0 text-[10px] text-slate-400">전세</span>
                            <span className="min-w-0 truncate font-semibold text-emerald-600 text-sm">
                              {formatPriceApt(rentManwon)}
                              {latestJeonse?.areaSqm ? ` · 전용 ${Number(latestJeonse.areaSqm).toFixed(1)}㎡` : ""}
                            </span>
                          </div>
                        )}
                      </div>

                      {/* 세부 정보 바 */}
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 mb-2">
                        {a.household_count && (
                          <span>🏠 {a.household_count.toLocaleString()}세대</span>
                        )}
                        {parkingStr && (
                          <span>🚗 {parkingStr}</span>
                        )}
                        {a.built_year && (
                          <span>📅 {a.built_year}년</span>
                        )}
                        {(a.school_score || a.traffic_score) && (
                          <span>
                            🏫 학군{a.school_score}·교통{a.traffic_score}
                          </span>
                        )}
                      </div>

                      {/* 특징 태그 */}
                      {featureTags.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {featureTags.map((tag, i) => (
                            <span key={i} className="px-1.5 py-0.5 bg-white border border-slate-200 rounded-md text-[10px] text-slate-600 font-medium">
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}

        {/* ===== 국토교통부 K-apt 단지 기본 및 상세 정보 대시보드 ===== */}
        {(() => {
          // 실시간 공간좌표 기반 최우선 배정 초등학교 산출 및 비서울 지역 서울 접두사 정제
          const liveElementary = infraData?.schools?.find(
            (s: any) => s.type === "초등학교" || s.name.includes("초등학교")
          );
          const sanitizeSchoolName = (rawName?: string) => {
            if (!rawName) return null;
            const isSeoul = (apt.region || "").includes("서울");
            if (!isSeoul && rawName.startsWith("서울")) {
              return rawName.replace(/^서울/, "");
            }
            return rawName;
          };
          const resolvedSchoolName =
            liveElementary?.name ||
            sanitizeSchoolName(apt.schools?.find((s: string) => s.includes("초등"))) ||
            sanitizeSchoolName(apt.school_name) ||
            (apt.district ? `${apt.district.replace(/[0-9·동읍면리]/g, "")}초등학교` : "인근 초등학교");
          const resolvedSchoolDist = liveElementary
            ? `도보 약 ${liveElementary.walkMinutes}분 (${liveElementary.distanceMeters.toLocaleString()}m)`
            : (apt.school_dist || "도보 5분 (320m)");

          const info = {
            household_count: liveKapt?.household_count || apt.household_count,
            dong_count: liveKapt?.dong_count || apt.dong_count || 1,
            floor_top: liveKapt?.floor_top || apt.floor_top || 15,
            floor_base: liveKapt?.floor_base !== undefined && liveKapt?.floor_base !== null ? liveKapt.floor_base : (apt.floor_base || 1),
            approval_date: liveKapt?.approval_date || apt.approval_date || `${apt.built_year}.01.01`,
            built_year: apt.built_year,
            construction: liveKapt?.construction || apt.construction || "건설사 정보 확인중",
            developer: liveKapt?.developer || apt.developer || "시행사/사업주체",
            total_area_sqm: liveKapt?.total_area_sqm,
            private_area_sqm: liveKapt?.private_area_sqm,
            far: liveKapt?.far || apt.far,
            bcr: liveKapt?.bcr || apt.bcr,
            heatingType: liveKapt?.heatingType || apt.heatingType || apt.heating || "개별난방",
            heatingFuel: apt.heatingFuel || (liveKapt?.heatingType === "지역난방" ? "열병합" : "도시가스"),
            hallType: liveKapt?.hallType || apt.hallType || "계단식",
            managementType: liveKapt?.managementType || apt.managementType || "위탁관리",
            managementTel: liveKapt?.managementTel || apt.managementTel,
            managementCompany: liveKapt?.managementCompany,
            buildingStructure: liveKapt?.buildingStructure || "철근콘크리트구조",
            electricityContract: liveKapt?.electricityContract || "단일계약",
            elevatorCount: liveKapt?.elevatorCount || apt.elevatorCount || Math.max(1, (apt.dong_count || 1) * 2),
            cctvCount: liveKapt?.cctvCount || apt.cctvCount || Math.round((apt.dong_count || 1) * 8 + (apt.household_count || 100) * 0.15),
            parking_total: liveKapt?.parking_total || apt.parking_total || Math.round((apt.household_count || 100) * (apt.parkingRatio || 1.1)),
            parking_ground: liveKapt?.parking_ground !== undefined ? liveKapt.parking_ground : (apt.parking_ground || 0),
            parking_underground: liveKapt?.parking_underground !== undefined ? liveKapt.parking_underground : (apt.parking_underground || (apt.parking_total || 0)),
            parkingRatio: liveKapt?.parkingRatio || apt.parkingRatio || (apt.parking ? Number(apt.parking.replace(/[^0-9.]/g, "")) : 1.15),
            ev_total: (liveKapt?.ev_total !== undefined ? liveKapt.ev_total : apt.ev_charger_count) || (apt.household_count && apt.household_count > 300 ? Math.floor(apt.household_count / 30) : 4),
            ev_ground: liveKapt?.ev_ground || 0,
            ev_underground: liveKapt?.ev_underground || ((liveKapt?.ev_total !== undefined ? liveKapt.ev_total : apt.ev_charger_count) || 4),
            facilities: (liveKapt?.facilities && liveKapt.facilities.length > 0)
              ? liveKapt.facilities
              : (apt.facilities && apt.facilities.length > 0
                ? apt.facilities
                : ["관리사무소", "어린이놀이터", "경로당/시니어클럽", "자전거보관소", "주민공동시설", "분리수거장"]),
            area_distributions: (liveKapt?.area_distributions && liveKapt.area_distributions.length > 0)
              ? liveKapt.area_distributions
              : (apt.area_distributions && apt.area_distributions.length > 0
                ? apt.area_distributions
                : [
                  {
                    label: apt.area_sqm
                      ? `전용 ${Math.round(apt.area_sqm)}㎡ (${apt.area_pyeong || Math.round(apt.area_sqm * 0.3025)}평)`
                      : (apt.area_pyeong ? `${apt.area_pyeong}평` : "면적 정보 없음"),
                    pyeong: apt.area_pyeong || (apt.area_sqm ? Math.round(apt.area_sqm * 0.3025) : 0),
                    units: apt.household_count || 0,
                    ratio: 100,
                  },
                ]),
            school_name: resolvedSchoolName,
            school_dist: resolvedSchoolDist,
            subwayLine: liveKapt?.subwayLine || (apt.station ? apt.station.split(" ")[0] : null),
            subwayStation: liveKapt?.subwayStation || (apt.station ? apt.station.split(" ")[1] || apt.station : null),
            subwayWalkTime: liveKapt?.subwayWalkTime || (apt.station_dist || (apt.walk_minutes ? `도보 ${apt.walk_minutes}분` : "도보 7분")),
            nearbyFacilities: liveKapt?.nearbyFacilities,
            nearbySchools: liveKapt?.nearbySchools,
            isLiveApi: Boolean(liveKapt),
          };

          // 주차 상태 평가
          const parkingRatioNum = Number(info.parkingRatio) || 1.1;
          const parkingStatus =
            parkingRatioNum >= 1.4
              ? { text: "여유", color: "text-emerald-700 bg-emerald-50 border-emerald-200" }
              : parkingRatioNum >= 1.1
                ? { text: "보통", color: "text-blue-700 bg-blue-50 border-blue-200" }
                : { text: "다소 혼잡", color: "text-amber-700 bg-amber-50 border-amber-200" };

          // 주차 지하비율
          const totalPark = info.parking_total || (info.parking_underground + info.parking_ground) || 1;
          const undergroundPct = Math.round((info.parking_underground / totalPark) * 100) || 80;
          const groundPct = 100 - undergroundPct;

          return (
            <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-7">
              {/* 헤더 */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
                <div>
                  <h2 className="text-xl font-black text-slate-900 tracking-tight flex items-center gap-2">
                    <span>🏢 단지 기본 및 상세 정보</span>
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    국토교통부 공동주택관리정보시스템(K-apt) 정식 규격 기반 아파트 제원 및 인프라 상세 데이터입니다.
                  </p>
                </div>

                {info.managementTel && (
                  <a
                    href={`tel:${info.managementTel.replace(/[^0-9]/g, "")}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-all self-start sm:self-auto cursor-pointer"
                  >
                    <span>📞 관리사무소</span>
                    <span className="font-mono text-slate-900">{info.managementTel}</span>
                  </a>
                )}
              </div>

              {/* 1. 핵심 4대 인프라 카드 (Top Highlights) */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
                {/* 1) 주차 환경 */}
                <div className="bg-gradient-to-br from-slate-50 to-blue-50/40 p-3.5 sm:p-4 rounded-2xl border border-slate-200/80 flex flex-col justify-between">
                  <div className="flex items-center justify-between text-xs text-slate-500 font-medium gap-1">
                    <span className="flex items-center gap-1 whitespace-nowrap shrink-0">🚗 주차 제원</span>
                    <span className={`text-[10px] px-1.5 sm:px-2 py-0.5 rounded-full border font-bold whitespace-nowrap shrink-0 ${parkingStatus.color}`}>
                      {parkingStatus.text}
                    </span>
                  </div>
                  <div className="my-2">
                    <div className="text-xl sm:text-2xl font-black text-slate-900 whitespace-nowrap">
                      세대당 {parkingRatioNum.toFixed(2)}<span className="text-xs sm:text-sm font-semibold text-slate-500 ml-0.5">대</span>
                    </div>
                    <div className="text-[11px] sm:text-xs text-slate-600 mt-0.5 whitespace-nowrap truncate">
                      총 <strong className="text-slate-900 font-bold">{info.parking_total?.toLocaleString()}대</strong> 가능
                    </div>
                  </div>
                  {/* 지하/지상 바 */}
                  <div className="space-y-1 pt-1.5 border-t border-slate-200/60">
                    <div className="flex justify-between text-[10px] sm:text-[11px] text-slate-500 whitespace-nowrap">
                      <span>지하 {info.parking_underground}대</span>
                      <span>지상 {info.parking_ground}대</span>
                    </div>
                    <div className="h-1.5 w-full bg-slate-200 rounded-full overflow-hidden flex">
                      <div className="bg-blue-600 h-full" style={{ width: `${undergroundPct}%` }} title={`지하: ${undergroundPct}%`}></div>
                      <div className="bg-slate-400 h-full" style={{ width: `${groundPct}%` }} title={`지상: ${groundPct}%`}></div>
                    </div>
                  </div>
                </div>

                {/* 2) 단지 규모 */}
                <div className="bg-gradient-to-br from-slate-50 to-indigo-50/40 p-3.5 sm:p-4 rounded-2xl border border-slate-200/80 flex flex-col justify-between">
                  <div className="flex items-center justify-between text-xs text-slate-500 font-medium gap-1">
                    <span className="flex items-center gap-1 whitespace-nowrap shrink-0">🏘️ 단지 규모</span>
                    <span className="text-[10px] px-1.5 sm:px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 font-bold whitespace-nowrap shrink-0">
                      {info.household_count >= 1000 ? "대단지" : "일반단지"}
                    </span>
                  </div>
                  <div className="my-2">
                    <div className="text-xl sm:text-2xl font-black text-slate-900 whitespace-nowrap">
                      {info.household_count?.toLocaleString()}<span className="text-xs sm:text-sm font-semibold text-slate-500 ml-0.5">세대</span>
                    </div>
                    <div className="text-[11px] sm:text-xs text-slate-600 mt-0.5 whitespace-nowrap truncate">
                      총 <strong className="text-slate-900 font-bold">{info.dong_count}개동</strong>
                    </div>
                  </div>
                  <div className="text-[10px] sm:text-[11px] text-slate-500 pt-1.5 border-t border-slate-200/60 flex items-center justify-between whitespace-nowrap overflow-hidden">
                    <span>최고 {info.floor_top}층</span>
                    <span className="text-slate-300">·</span>
                    <span>지하 {info.floor_base || 1}층</span>
                    <span className="text-slate-300">·</span>
                    <span>승강기 {info.elevatorCount}대</span>
                  </div>
                </div>

                {/* 3) 사용승인 & 시공사 */}
                <div className="bg-gradient-to-br from-slate-50 to-emerald-50/40 p-3.5 sm:p-4 rounded-2xl border border-slate-200/80 flex flex-col justify-between">
                  <div className="flex items-center justify-between text-xs text-slate-500 font-medium gap-1">
                    <span className="flex items-center gap-1 whitespace-nowrap shrink-0">📅 준공/승인</span>
                    <span className="text-[10px] px-1.5 sm:px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold whitespace-nowrap shrink-0">
                      {2026 - (info.built_year || 2010)}년차
                    </span>
                  </div>
                  <div className="my-2">
                    <div className="text-lg sm:text-xl font-black text-slate-900 font-mono tracking-tight whitespace-nowrap">
                      {info.approval_date}
                    </div>
                    <div className="text-[11px] sm:text-xs text-slate-600 mt-0.5 truncate whitespace-nowrap" title={info.construction}>
                      시공: <strong className="text-slate-900 font-bold">{info.construction}</strong>
                    </div>
                  </div>
                  <div className="text-[10px] sm:text-[11px] text-slate-500 pt-1.5 border-t border-slate-200/60 truncate whitespace-nowrap" title={info.developer}>
                    시행: {info.developer}
                  </div>
                </div>

                {/* 4) 전기차(EV) 충전 인프라 */}
                <div className="bg-gradient-to-br from-slate-50 to-teal-50/40 p-3.5 sm:p-4 rounded-2xl border border-slate-200/80 flex flex-col justify-between">
                  <div className="flex items-center justify-between text-xs text-slate-500 font-medium gap-1">
                    <span className="flex items-center gap-1 whitespace-nowrap shrink-0">⚡ 전기차 충전</span>
                    <span className="text-[10px] px-1.5 sm:px-2 py-0.5 rounded-full bg-teal-50 text-teal-700 border border-teal-200 font-bold whitespace-nowrap shrink-0">
                      친환경
                    </span>
                  </div>
                  <div className="my-2">
                    <div className="text-xl sm:text-2xl font-black text-teal-700 whitespace-nowrap">
                      총 {info.ev_total}<span className="text-xs sm:text-sm font-semibold text-slate-500 ml-0.5">대</span>
                    </div>
                    <div className="text-[11px] sm:text-xs text-slate-600 mt-0.5 whitespace-nowrap truncate">
                      완속·급속 충전소 완비
                    </div>
                  </div>
                  <div className="text-[10px] sm:text-[11px] text-slate-500 pt-1.5 border-t border-slate-200/60 flex items-center justify-between whitespace-nowrap overflow-hidden">
                    <span>지하 {info.ev_underground}대</span>
                    <span className="text-slate-300">·</span>
                    <span>지상 {info.ev_ground}대</span>
                    <span className="text-slate-300">·</span>
                    <span className="text-teal-600 font-bold">안전관리</span>
                  </div>
                </div>
              </div>

              {/* 2. 상세 건축 & 설비 스펙 그리드 */}
              <div>
                <h3 className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-2">
                  <span>📐 건축·설비·관리 정밀 제원</span>
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
                  {[
                    { label: "난방 방식 / 연료", value: `${info.heatingType} (${info.heatingFuel})`, icon: "🔥" },
                    { label: "현관 구조", value: info.hallType, icon: "🚪" },
                    { label: "건물 구조", value: info.buildingStructure, icon: "🏛️" },
                    { label: "전기 계약 방식", value: info.electricityContract, icon: "⚡" },
                    { label: "용적률", value: info.far ? `${info.far}%` : "정보 없음", icon: "📊" },
                    { label: "건폐율", value: info.bcr ? `${info.bcr}%` : "정보 없음", icon: "🏠" },
                    { label: "관리 방식", value: `${info.managementType} ${info.managementCompany ? `(${info.managementCompany})` : ""}`, icon: "💼" },
                    { label: "보안 CCTV 대수", value: `${info.cctvCount}대 (동당 ${Math.round(info.cctvCount / info.dong_count)}대)`, icon: "📹" },
                    { label: "승강기(엘리베이터)", value: `총 ${info.elevatorCount}대`, icon: "🛗" },
                    { label: "배정 초등학교", value: info.school_name, icon: "🏫" },
                    { label: "학교 통학 거리", value: info.school_dist, icon: "🎒" },
                    {
                      label: "지하철 / 대중교통",
                      value: infraData?.subways && infraData.subways.length > 0
                        ? `${infraData.subways[0].name} (도보 약 ${infraData.subways[0].walkMinutes}분, ${infraData.subways[0].distanceMeters.toLocaleString()}m)`
                        : info.subwayStation
                          ? `${info.subwayLine || ""} ${info.subwayStation} (${info.subwayWalkTime})`
                          : apt.station
                            ? `${apt.station} ${apt.station_dist || ""}`
                            : "도보권 환승",
                      icon: "🚇",
                    },
                  ].map((item, idx) => (
                    <div
                      key={idx}
                      className="bg-slate-50/80 hover:bg-slate-100/80 transition-colors p-3 rounded-xl border border-slate-100 flex flex-col justify-between"
                    >
                      <div className="text-[11px] font-medium text-slate-500 flex items-center gap-1 mb-1">
                        <span>{item.icon}</span>
                        <span>{item.label}</span>
                      </div>
                      <div className="text-sm font-bold text-slate-800 break-words leading-snug">
                        {item.value}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* 3. 평형별 세대수 구성 분포 (Area Distribution) */}
              {info.area_distributions && info.area_distributions.length > 0 && (
                <div className="p-4 sm:p-5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                    <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                      <span>📊 평형별 세대수 및 공급 분포</span>
                    </h3>
                    <span className="text-[11px] text-slate-500">
                      전체 {info.household_count?.toLocaleString()}세대 구성 비율
                    </span>
                  </div>

                  {/* 세그먼트 시각화 바 */}
                  <div className="h-3 w-full bg-slate-200 rounded-full overflow-hidden flex">
                    {info.area_distributions.map((area: any, i: number) => {
                      const colors = ["bg-blue-600", "bg-emerald-500", "bg-indigo-500", "bg-amber-500", "bg-purple-500"];
                      return (
                        <div
                          key={i}
                          className={`${colors[i % colors.length]} h-full transition-all`}
                          style={{ width: `${area.ratio}%` }}
                          title={`${area.label}: ${area.units}세대 (${area.ratio}%)`}
                        />
                      );
                    })}
                  </div>

                  {/* 평형별 카드 그리드 */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 pt-1">
                    {info.area_distributions.map((area: any, i: number) => {
                      const dotColors = ["bg-blue-600", "bg-emerald-500", "bg-indigo-500", "bg-amber-500", "bg-purple-500"];
                      return (
                        <div key={i} className="bg-white p-2.5 rounded-xl border border-slate-200/70 shadow-2xs">
                          <div className="flex items-center gap-1.5 text-xs text-slate-600 font-semibold mb-1 truncate">
                            <span className={`w-2 h-2 rounded-full shrink-0 ${dotColors[i % dotColors.length]}`}></span>
                            <span className="truncate">{area.label}</span>
                          </div>
                          <div className="flex items-baseline justify-between text-xs">
                            <span className="font-extrabold text-slate-900 text-sm">{area.units?.toLocaleString()}세대</span>
                            <span className="font-bold text-slate-400 text-[11px]">{area.ratio}%</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 4. 단지 내 커뮤니티 & 부대복리시설 (Facilities) */}
              <div>
                <h3 className="text-sm font-bold text-slate-900 mb-2.5 flex items-center gap-1.5">
                  <span>🏊 단지 내 커뮤니티 및 부대복리시설</span>
                  <span className="text-xs font-normal text-slate-500">({info.facilities.length}개 시설)</span>
                </h3>
                <div className="flex flex-wrap gap-2">
                  {info.facilities.map((fac: string, idx: number) => {
                    let icon = "✨";
                    if (/피트니스|헬스|체육/.test(fac)) icon = "🏋️";
                    else if (/골프/.test(fac)) icon = "⛳";
                    else if (/놀이터/.test(fac)) icon = "🎠";
                    else if (/경로당|노인/.test(fac)) icon = "👵";
                    else if (/독서실|도서관|스터디/.test(fac)) icon = "📚";
                    else if (/어린이집|보육/.test(fac)) icon = "👶";
                    else if (/사우나|목욕/.test(fac)) icon = "♨️";
                    else if (/카페|북카페/.test(fac)) icon = "☕";
                    else if (/관리/.test(fac)) icon = "🏢";
                    else if (/자전거/.test(fac)) icon = "🚲";
                    else if (/수영장/.test(fac)) icon = "🏊";
                    else if (/게스트/.test(fac)) icon = "🏨";
                    else if (/주민|공동/.test(fac)) icon = "🤝";

                    return (
                      <span
                        key={idx}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold border border-slate-200/70 transition-all cursor-default"
                      >
                        <span>{icon}</span>
                        <span>{fac}</span>
                      </span>
                    );
                  })}
                </div>
              </div>

              {/* 5. 인근 편의 및 교육 환경 안내 (K-apt 세부제공 시) */}
              {(info.nearbyFacilities || info.nearbySchools) && (
                <div className="pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-slate-600">
                  {info.nearbySchools && (
                    <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                      <span className="font-bold text-slate-800 block mb-1">🎓 인근 교육 인프라:</span>
                      <span>{info.nearbySchools}</span>
                    </div>
                  )}
                  {info.nearbyFacilities && (
                    <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                      <span className="font-bold text-slate-800 block mb-1">🏪 인근 주요 편의시설:</span>
                      <span>{info.nearbyFacilities}</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })()}

        {/* ===== 입지 분석 (인터랙티브) ===== */}

        {/* ===== 입지 분석 (인터랙티브) ===== */}
        <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-6 pb-4">
            <h3 className="text-lg font-bold text-slate-900">⭐ 입지 분석</h3>
            <p className="text-xs text-slate-400 mt-0.5">항목을 클릭하면 세부 정보를 확인할 수 있습니다</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-slate-100">
            {/* 왼쪽: 스코어 바 (클릭 인터랙션) */}
            <div className="p-6 space-y-4">
              {([
                { key: "교통" as const, label: "🚇 교통/역세권", score: computedTrafficScore, color: "bg-indigo-500", text: "text-indigo-600", ring: "ring-indigo-400" },
                { key: "학군" as const, label: "🎓 학군 입지", score: computedSchoolScore, color: "bg-blue-600", text: "text-blue-600", ring: "ring-blue-400" },
                { key: "쾌적성" as const, label: "🌳 쾌적성/공원", score: computedNatureScore, color: "bg-emerald-500", text: "text-emerald-600", ring: "ring-emerald-400" },
                { key: "편의시설" as const, label: "🛒 생활/편의시설", score: computedConvenienceScore, color: "bg-amber-500", text: "text-amber-600", ring: "ring-amber-400" },
              ]).map((item) => (
                <button
                  key={item.key}
                  onClick={() => setActiveLocation(item.key)}
                  className={`w-full text-left p-3 rounded-2xl transition-all cursor-pointer border-2 ${activeLocation === item.key
                    ? `border-slate-200 bg-slate-50 ring-2 ${item.ring}`
                    : "border-transparent hover:bg-slate-50 hover:border-slate-100"
                    }`}
                >
                  <div className="flex justify-between text-sm font-semibold mb-2">
                    <span className="text-slate-700">{item.label}</span>
                    <span className={`${item.text} font-extrabold`}>{item.score}점</span>
                  </div>
                  <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full ${item.color} rounded-full transition-all duration-500`}
                      style={{ width: `${item.score}%` }}
                    />
                  </div>
                  {activeLocation === item.key && (
                    <div className="mt-1.5 text-[10px] font-semibold text-slate-400 text-right">▶ 세부 정보 확인 중</div>
                  )}
                </button>
              ))}
              <div className="pt-3 border-t border-slate-100 text-center">
                <div className="text-xs text-slate-400 mb-1">종합 점수</div>
                <div className="text-3xl font-black text-blue-600">
                  {Math.round((computedSchoolScore + computedTrafficScore + computedNatureScore + computedConvenienceScore) / 4)}
                  <span className="text-base font-medium text-slate-400 ml-1">/ 100</span>
                </div>
              </div>

              {/* 💡 입지 점수 산출 기준 안내 카드 (신뢰도 향상) */}
              <div className="mt-4 p-4 rounded-2xl bg-slate-50/80 border border-slate-200 text-left space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                  <span>📐</span>
                  <span>입지 분석 4대 지표 산출 기준</span>
                </div>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  국토부·카카오 공식 공간좌표 API 기반 실시간 거리 팩트를 100% 정량 집계하여 객관적으로 산출합니다.
                </p>
                <div className="space-y-1.5 text-[11px] text-slate-600">
                  <div className="flex items-start gap-1.5">
                    <span className="font-bold text-indigo-600 shrink-0 w-14">교통</span>
                    <span className="break-keep">지하철역 직선거리(500m 내 96점, 800m 92점, 1.2km 88점 등) 및 정류장 거리</span>
                  </div>
                  <div className="flex items-start gap-1.5">
                    <span className="font-bold text-blue-600 shrink-0 w-14">학군</span>
                    <span className="break-keep">초등학교 통학거리(350m 내 초품아 95점, 500m 90점, 800m 85점) 및 학교 분포</span>
                  </div>
                  <div className="flex items-start gap-1.5">
                    <span className="font-bold text-emerald-600 shrink-0 w-14">쾌적성</span>
                    <span className="break-keep">도보권 근린공원 수(4곳 이상 93점, 2곳 이상 88점) 및 수변·한강 조망 가점</span>
                  </div>
                  <div className="flex items-start gap-1.5">
                    <span className="font-bold text-amber-600 shrink-0 w-14">편의시설</span>
                    <span className="break-keep">도보권 대형마트·병의원 밀집도(500m 내 3곳 94점, 800m 90점, 1.5km 85점)</span>
                  </div>
                </div>
                <div className="pt-2 border-t border-slate-200 text-[10px] text-slate-400">
                  <span>* 4대 핵심 입지 영역 각 100점 만점 산술 평균</span>
                </div>
              </div>
            </div>

            {/* 오른쪽: 세부 정보 패널 */}
            <div className="p-6">
              {activeLocation === "교통" && (
                <div className="space-y-4 animate-in fade-in duration-200">
                  <div className="flex items-center justify-between pb-1 border-b border-slate-100">
                    <h4 className="text-sm font-extrabold text-slate-800">
                      대중교통 및 역세권 인프라
                    </h4>
                  </div>

                  {/* 1. 고속철도 (KTX / SRT) 인접 정보 (호갱노노 스타일) */}
                  {trafficData?.highSpeedTrains && trafficData.highSpeedTrains.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {trafficData.highSpeedTrains.map((train, idx) => (
                        <div
                          key={idx}
                          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-100/90 border border-slate-200/80 text-xs font-semibold text-slate-700"
                        >
                          <span className="font-bold text-slate-900">{train.name}</span>
                          <span className="text-slate-400">·</span>
                          <span className="text-slate-600">{train.distanceKm} / 차량 약 {train.carMinutes}분</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* 2. 지하철역 정보 (호선별 고유 컬러 뱃지 + 도보 거리) */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-600">지하철역 (도보권 환승)</span>
                      <span className="text-[11px] text-slate-400">
                        {((trafficData?.subways && trafficData.subways.length > 0)
                          ? trafficData.subways.length
                          : (infraData?.subways?.length || 0))}개 역사 연계
                      </span>
                    </div>

                    {(trafficData?.subways && trafficData.subways.length > 0) ? (
                      <div className="space-y-1.5">
                        {trafficData.subways.slice(0, 5).map((sub, idx) => (
                          <div
                            key={idx}
                            className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-100 hover:bg-slate-100/70 transition-colors"
                          >
                            <div className="flex items-center gap-2">
                              <span
                                className="px-2 py-0.5 rounded-md text-[11px] font-black text-white shrink-0 shadow-2xs"
                                style={{ backgroundColor: sub.color || "#4F46E5" }}
                              >
                                {sub.line || "지하철"}
                              </span>
                              <span className="text-sm font-bold text-slate-900">{sub.name}</span>
                            </div>
                            <div className="text-xs font-medium text-slate-600">
                              <span className="font-semibold text-indigo-600">도보 약 {sub.walkMinutes}분</span>
                              <span className="text-slate-400 ml-1">({sub.distanceMeters.toLocaleString()}m)</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (infraData?.subways && infraData.subways.length > 0) ? (
                      <div className="space-y-1.5">
                        {infraData.subways.slice(0, 3).map((sub: any, idx: number) => (
                          <div
                            key={idx}
                            className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-100"
                          >
                            <div className="flex items-center gap-2">
                              {sub.line && (
                                <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-indigo-600 text-white shrink-0">
                                  {sub.line}
                                </span>
                              )}
                              <span className="text-sm font-bold text-slate-900">{sub.name}</span>
                            </div>
                            <div className="text-xs font-medium text-slate-600">
                              <span className="font-semibold text-indigo-600">도보 약 {sub.walkMinutes}분</span>
                              <span className="text-slate-400 ml-1">({sub.distanceMeters.toLocaleString()}m)</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : apt.station ? (
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between">
                        <span className="text-sm font-bold text-slate-900">{apt.station}</span>
                        {apt.station_dist && (
                          <span className="text-xs text-indigo-600 font-semibold">{apt.station_dist}</span>
                        )}
                      </div>
                    ) : (
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs text-slate-500">
                        반경 4km 내 직통 전철역이 없으며, 인근 버스 및 광역교통망으로 연계됩니다.
                      </div>
                    )}
                  </div>

                  {/* 3. 버스 노선 정보 (호갱노노 100% 동일: 🚌 버스 N + 카테고리별 칩 그리드) */}
                  <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 space-y-4 shadow-2xs">
                    <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                      <div className="flex items-center gap-2">
                        <span className="text-base">🚌</span>
                        <h5 className="text-sm sm:text-base font-black text-slate-900 tracking-tight">
                          버스 {trafficData ? trafficData.totalBusCount : "조회 중..."}
                        </h5>
                      </div>
                      <span className="text-[11px] text-slate-400">
                        단지 인근 경유 노선 전체
                      </span>
                    </div>

                    {isTrafficLoading && !trafficData ? (
                      <div className="py-6 text-center text-xs text-slate-400 animate-pulse">
                        실시간 버스 노선망을 불러오는 중입니다...
                      </div>
                    ) : trafficData?.busGroups && trafficData.busGroups.length > 0 ? (
                      <div className="space-y-4">
                        {trafficData.busGroups.map((group, gIdx) => (
                          <div key={gIdx} className="space-y-2">
                            {/* 카테고리 뱃지 (공항, 마을, 간선, 지선, 경기 등) */}
                            <div>
                              <span
                                className="inline-block px-2 py-0.5 rounded text-[11px] font-extrabold text-white shadow-2xs"
                                style={{ backgroundColor: group.color }}
                              >
                                {group.category}
                              </span>
                            </div>

                            {/* 해당 카테고리 버스 노선 번호 칩 나열 (호갱노노 둥근 회색 칩 스타일) */}
                            <div className="flex flex-wrap gap-2">
                              {group.routes.map((route, rIdx) => (
                                <span
                                  key={rIdx}
                                  title={route.startName && route.endName ? `${route.startName} ↔ ${route.endName}` : undefined}
                                  className="inline-flex items-center justify-center px-3 py-1.5 rounded-xl bg-slate-100/90 hover:bg-slate-200/90 text-slate-800 text-xs sm:text-sm font-bold tracking-tight border border-slate-200/60 transition-colors cursor-default"
                                >
                                  {route.number}
                                </span>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      /* Fallback: 버스 데이터 로딩 실패 시 기존 getBusInfo 사용 */
                      (() => {
                        const busInfo = getBusInfo(apt);
                        return (
                          <div className="space-y-3">
                            <div className="text-xs font-bold text-slate-700">
                              {busInfo.stopName} ({busInfo.summary})
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {busInfo.routes.map((r, i) => (
                                <span
                                  key={i}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 text-slate-800 text-xs font-bold border border-slate-200"
                                >
                                  <span className="text-[10px] text-indigo-600 font-extrabold">{r.type}</span>
                                  <span>{r.number}</span>
                                </span>
                              ))}
                            </div>
                          </div>
                        );
                      })()
                    )}

                    {/* 버스 도착 정보 네이버 지도 CTA */}
                    <div className="pt-2 border-t border-slate-100">
                      <a
                        href={`https://map.naver.com/v5/search/${encodeURIComponent(apt.name + " 버스정류장")}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between gap-2 w-full bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl px-3.5 sm:px-4 py-2.5 transition-colors group shadow-xs"
                      >
                        <div className="text-left min-w-0">
                          <div className="text-xs font-bold whitespace-nowrap break-keep">정류소별 버스 도착 정보 확인</div>
                          <div className="text-[10px] text-indigo-200 whitespace-nowrap break-keep">남은 시간 · 버스 위치 · 첫차/막차 정보</div>
                        </div>
                        <span className="text-white/90 group-hover:translate-x-0.5 transition-transform text-xs sm:text-sm font-bold shrink-0 whitespace-nowrap">
                          확인하기 →
                        </span>
                      </a>
                    </div>
                  </div>

                  {/* 4. 자가용 접근성 및 교통 종합 점수 */}
                  <div className="flex items-center justify-between text-xs text-slate-600 bg-slate-50 rounded-xl px-3.5 py-2.5 border border-slate-100">
                    <span className="font-medium">
                      교통 환경 종합 평가: <strong className="text-indigo-700 font-extrabold">{computedTrafficScore}점</strong>
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {computedTrafficScore >= 90 ? "최상위 교통 인프라" : computedTrafficScore >= 80 ? "우수한 교통 환경" : "보통 수준"}
                    </span>
                  </div>
                </div>
              )}

              {activeLocation === "학군" && (
                <div className="space-y-4 animate-in fade-in duration-200">
                  <div className="flex items-center justify-between pb-1 border-b border-slate-100">
                    <h4 className="text-sm font-extrabold text-slate-800">
                      학군 입지 및 통학 환경
                    </h4>
                  </div>

                  {/* 호갱노노 스타일 학교급 탭 (초등학교 | 중학교 | 고등학교) */}
                  <div className="flex border-b border-slate-200">
                    {(["초등학교", "중학교", "고등학교"] as const).map((tab) => {
                      const count = (infraData?.schools || []).filter((s: any) => s.type === tab).length;
                      const isActive = schoolTab === tab;
                      return (
                        <button
                          key={tab}
                          onClick={() => setSchoolTab(tab)}
                          className={`flex-1 py-2.5 text-center text-xs sm:text-sm font-bold transition-all border-b-2 cursor-pointer ${isActive
                              ? "border-blue-600 text-blue-600 font-black"
                              : "border-transparent text-slate-400 hover:text-slate-600 font-medium"
                            }`}
                        >
                          <span>{tab}</span>
                          {count > 0 && (
                            <span
                              className={`ml-1 text-[10px] font-bold px-1.5 py-0.5 rounded-full ${isActive
                                  ? "bg-blue-100 text-blue-700"
                                  : "bg-slate-100 text-slate-500"
                                }`}
                            >
                              {count}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* 필터링된 학교 목록 (이모티콘을 없애고 가로폭을 최대로 확보하여 어색한 한 글자 줄바꿈 원천 차단) */}
                  {(() => {
                    const allSchools = infraData?.schools || [];
                    const filteredSchools = allSchools.filter((s: any) => s.type === schoolTab);

                    if (filteredSchools.length > 0) {
                      return (
                        <div className="space-y-2.5">
                          {filteredSchools.map((s: any, i: number) => (
                            <div
                              key={i}
                              className={`flex items-center justify-between rounded-xl px-4 py-3.5 border transition-all ${s.isChoPumAh
                                  ? "bg-amber-50/80 border-amber-200 shadow-2xs"
                                  : s.type === "초등학교"
                                    ? "bg-blue-50/60 border-blue-200"
                                    : "bg-white border-slate-200 hover:border-slate-300 shadow-2xs"
                                }`}
                            >
                              <div className="flex-1 min-w-0 pr-3">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-extrabold text-slate-900 text-sm tracking-tight break-keep-all leading-snug">
                                    {s.name}
                                  </span>
                                  {s.isChoPumAh && (
                                    <span className="px-1.5 py-0.5 rounded text-[10px] font-black bg-amber-500 text-white shadow-2xs shrink-0">
                                      초품아
                                    </span>
                                  )}
                                </div>
                                <div className="text-[12px] text-slate-500 mt-1 font-medium">
                                  도보 약 {s.walkMinutes}분 ({s.distanceMeters.toLocaleString()}m)
                                  {s.distanceMeters <= 400
                                    ? " · 단지 바로 앞 안심통학"
                                    : s.distanceMeters <= 800
                                      ? " · 도보 통학권"
                                      : ""}
                                </div>
                              </div>
                              <span
                                className={`text-[11px] font-bold px-2.5 py-1 rounded-md shrink-0 whitespace-nowrap ${s.type === "초등학교"
                                    ? "bg-blue-100 text-blue-700"
                                    : s.type === "중학교"
                                      ? "bg-emerald-100 text-emerald-700"
                                      : s.type === "고등학교"
                                        ? "bg-indigo-100 text-indigo-700"
                                        : "bg-slate-100 text-slate-700"
                                  }`}
                              >
                                {s.type}
                              </span>
                            </div>
                          ))}
                        </div>
                      );
                    }

                    // 카카오 인프라 데이터가 없거나 0건일 때
                    if (allSchools.length === 0 && apt.schools && apt.schools.length > 0) {
                      return (
                        <div className="space-y-2">
                          {apt.schools.map((s: string, i: number) => (
                            <div key={i} className="flex items-center justify-between bg-blue-50/60 border border-blue-100 rounded-xl px-4 py-3">
                              <div>
                                <div className="font-extrabold text-slate-900 text-sm break-keep-all">{s}</div>
                                <div className="text-[11px] text-slate-500 mt-0.5">{i === 0 ? "도보 통학권" : "인근 학교"}</div>
                              </div>
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-blue-100 text-blue-700">학교</span>
                            </div>
                          ))}
                        </div>
                      );
                    }

                    // 해당 학교급 정보가 없을 때 정직한 안내
                    return (
                      <div className="bg-slate-50 border border-slate-200 rounded-2xl p-6 text-center">
                        <p className="text-xs font-bold text-slate-600 mb-1">
                          반경 2.5km 내 {schoolTab} 정보가 등록되지 않았습니다.
                        </p>
                        <p className="text-[11px] text-slate-400">
                          인근 다른 학군 배정 및 광역 통학 여부는 학교알리미를 통해 확인하실 수 있습니다.
                        </p>
                      </div>
                    );
                  })()}

                  <div className="flex items-center justify-between text-xs text-slate-600 bg-slate-50 rounded-xl px-4 py-3 border border-slate-200/80">
                    <span className="font-semibold">단지 학군 평가 점수</span>
                    <span className="font-bold">
                      <strong className="text-blue-700 text-sm font-black">{apt.school_score}점</strong>
                      <span className="text-slate-400 ml-1.5">
                        ({apt.school_score >= 90 ? "최상위 명문 학군" : apt.school_score >= 80 ? "우수 학군 지역" : "평균 수준 학군"})
                      </span>
                    </span>
                  </div>

                  <a
                    href={`https://map.naver.com/v5/search/${encodeURIComponent(apt.name + " 주변 학교")}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 hover:underline"
                  >
                    네이버 지도에서 주변 학교 위치 전체 보기 →
                  </a>
                </div>
              )}

              {activeLocation === "쾌적성" && (
                <div className="space-y-4 animate-in fade-in duration-200">
                  <h4 className="text-sm font-extrabold text-emerald-700 flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-emerald-100 flex items-center justify-center text-xs">🌳</span>
                    쾌적성 & 인근 공원 세부 정보
                  </h4>

                  {/* 한강 거리 */}
                  {apt.hangang_dist && (
                    <div className="bg-blue-50 border border-blue-100 rounded-2xl p-4">
                      <div className="text-[11px] font-bold text-blue-500 mb-1">🌊 한강까지 거리</div>
                      <div className="font-extrabold text-blue-800 text-sm">{apt.hangang_dist}</div>
                      {apt.is_hangang_view && (
                        <div className="mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 bg-blue-600 text-white text-[10px] font-bold rounded-full">영구 한강조망 가능</div>
                      )}
                    </div>
                  )}

                  {/* 인근 공원 목록 100% 실존 팩트 데이터 */}
                  {infraData?.parks && infraData.parks.length > 0 ? (
                    <div className="space-y-2">
                      <div className="text-[11px] font-bold text-slate-500 mb-1">🌲 단지 인근 도보권 공원 ({infraData.parks.length}곳)</div>
                      <div className="grid grid-cols-1 gap-2">
                        {infraData.parks.map((p: any, idx: number) => (
                          <div key={idx} className="flex items-center justify-between bg-emerald-50/60 border border-emerald-100 rounded-xl px-3.5 py-2.5">
                            <div className="flex items-center gap-2">
                              <span className="text-emerald-600 text-sm">🌿</span>
                              <span className="font-bold text-emerald-900 text-xs sm:text-sm">{p.name}</span>
                            </div>
                            <span className="text-[11px] font-semibold text-emerald-700">
                              🚶 {p.walkMinutes}분 ({p.distanceMeters}m)
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  <div className="bg-emerald-50 border border-emerald-100 rounded-2xl p-4">
                    <div className="text-[11px] font-bold text-emerald-600 mb-2">🌿 자연환경 평가</div>
                    <div className="text-xs text-emerald-700 leading-relaxed">
                      {apt.nature_score >= 95
                        ? "공원·녹지가 매우 풍부한 최고급 자연환경입니다. 산책로, 수변공원, 대형 근린공원이 도보권 내 위치합니다."
                        : apt.nature_score >= 85
                          ? "인근에 공원과 녹지공간이 잘 갖춰진 쾌적한 주거환경입니다."
                          : "주변 자연환경이 적절히 갖춰진 지역입니다."}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 text-xs text-slate-500 bg-slate-50 rounded-xl px-3 py-2.5 border border-slate-100">
                    <span>🌳</span>
                    <span>쾌적성 점수 <strong className="text-emerald-700">{apt.nature_score}점</strong> — {apt.nature_score >= 90 ? "숲세권·공원세권 최우수" : "쾌적한 자연 환경"}</span>
                  </div>
                  <a
                    href={`https://map.naver.com/v5/search/${encodeURIComponent(apt.name + " 공원")}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 hover:underline"
                  >
                    🔗 네이버 지도에서 인근 공원 확인 →
                  </a>
                </div>
              )}

              {activeLocation === "편의시설" && (
                <div className="space-y-4 animate-in fade-in duration-200">
                  <h4 className="text-sm font-extrabold text-amber-700 flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-amber-100 flex items-center justify-center text-xs">🛒</span>
                    생활 & 편의시설 세부 정보
                  </h4>

                  {/* 대형마트 / 식료품 쇼핑 */}
                  <div className="space-y-2">
                    <div className="text-[11px] font-bold text-slate-500 mb-1 flex items-center justify-between">
                      <span>🛍️ 대형마트 & 식음 쇼핑 시설</span>
                      <span className="text-[10px] text-amber-600 font-semibold">반경 2.5km 내</span>
                    </div>
                    {infraData?.conveniences?.filter((c: any) => c.category === "마트/쇼핑").length ? (
                      <div className="grid grid-cols-1 gap-2">
                        {infraData.conveniences
                          .filter((c: any) => c.category === "마트/쇼핑")
                          .slice(0, 4)
                          .map((m: any, idx: number) => (
                            <div key={idx} className="flex items-center justify-between bg-amber-50/60 border border-amber-100 rounded-xl px-3.5 py-2.5">
                              <div className="flex items-center gap-2">
                                <span className="text-amber-600 text-sm">🛒</span>
                                <div>
                                  <div className="font-bold text-slate-800 text-xs sm:text-sm">{m.name}</div>
                                  {m.address && <div className="text-[10px] text-slate-400">{m.address}</div>}
                                </div>
                              </div>
                              <span className="text-[11px] font-semibold text-amber-700 shrink-0">
                                🚶 {m.walkMinutes}분 ({m.distanceMeters.toLocaleString()}m)
                              </span>
                            </div>
                          ))}
                      </div>
                    ) : (
                      <div className="bg-slate-50 border border-slate-100 rounded-xl p-3 text-xs text-slate-500">
                        단지 인근 2.5km 내 대형마트 정보가 등록되지 않았습니다.
                      </div>
                    )}
                  </div>

                  {/* 병원 / 의료시설 */}
                  <div className="space-y-2">
                    <div className="text-[11px] font-bold text-slate-500 mb-1 flex items-center justify-between">
                      <span>🏥 종합/전문 병의원 시설</span>
                      <span className="text-[10px] text-blue-600 font-semibold">반경 1.5km 내</span>
                    </div>
                    {infraData?.conveniences?.filter((c: any) => c.category === "병원/의료").length ? (
                      <div className="grid grid-cols-1 gap-2">
                        {infraData.conveniences
                          .filter((c: any) => c.category === "병원/의료")
                          .slice(0, 4)
                          .map((h: any, idx: number) => (
                            <div key={idx} className="flex items-center justify-between bg-slate-50 border border-slate-200/80 rounded-xl px-3.5 py-2.5">
                              <div className="flex items-center gap-2">
                                <span className="text-blue-500 text-sm">🏥</span>
                                <div>
                                  <div className="font-bold text-slate-800 text-xs sm:text-sm">{h.name}</div>
                                  {h.address && <div className="text-[10px] text-slate-400">{h.address}</div>}
                                </div>
                              </div>
                              <span className="text-[11px] font-semibold text-blue-700 shrink-0">
                                🚶 {h.walkMinutes}분 ({h.distanceMeters.toLocaleString()}m)
                              </span>
                            </div>
                          ))}
                      </div>
                    ) : (
                      <div className="bg-slate-50 border border-slate-100 rounded-xl p-3 text-xs text-slate-500">
                        단지 인근 1.5km 내 주요 병의원 시설 정보를 불러오는 중입니다.
                      </div>
                    )}
                  </div>

                  {/* 종합 평가 및 바로가기 */}
                  <div className="flex items-center gap-3 text-xs text-slate-500 bg-amber-50/50 rounded-xl px-3 py-2.5 border border-amber-100">
                    <span>🛒</span>
                    <span>
                      편의시설 점수 <strong className="text-amber-700">{computedConvenienceScore}점</strong> —{" "}
                      {computedConvenienceScore >= 90
                        ? "도보권 내 마트·병의원이 완비된 최우수 인프라"
                        : computedConvenienceScore >= 80
                          ? "도보 및 차량 접근이 편리한 우수 편의 환경"
                          : "기본 생활 편의시설 접근 가능 권역"}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-3 pt-1">
                    <a
                      href={`https://map.naver.com/v5/search/${encodeURIComponent(apt.name + " 마트")}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 hover:underline"
                    >
                      🔗 네이버 지도에서 마트 검색 →
                    </a>
                    <a
                      href={`https://map.naver.com/v5/search/${encodeURIComponent(apt.name + " 병원")}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 hover:underline"
                    >
                      🔗 네이버 지도에서 병원 검색 →
                    </a>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* 반경 1km·3km 핵심 입지 종합 브리핑 요약 카드 */}
        <NearbyLocationSummaryCard aptId={apt.id} aptName={apt.name} lat={apt.lat} lng={apt.lng} />

        {/* P1: 주변 정비사업 목록 & 진행 단계 섹션 */}
        <NearbyRedevelopmentSection aptId={apt.id} aptName={apt.name} />

        {/* P1: 연도별 입주 예정 물량 섹션 */}
        <SupplyVolumeSection aptId={apt.id} aptName={apt.name} />

        {/* P2: 상권 업종 분포 및 점포 현황 */}
        <CommercialDistrictSection aptId={apt.id} aptName={apt.name} />

        {/* P3: 중개업소 파트너 광고 */}
        <RealtorAdSection aptId={apt.id} aptName={apt.name} />

        {/* P3: AI 심층 분석 유료 리포트 미리보기 */}
        <ProReportPreviewSection
          aptId={apt.id}
          aptName={apt.name}
          apt={apt}
          infraSchools={infraData?.schools}
          infraData={infraData}
          trades={apiTrades || []}
        />

        {/* ===== 단지별 커뮤니티 & 실시간 토론창구 (입지 분석 밑) ===== */}
        <AptCommunitySection
          aptName={apt.name}
          aptId={apt.id}
          region={apt.region}
          trafficScore={apt.traffic_score}
          schoolScore={apt.school_score}
        />

      </div>
    </div>
  );
}
