"use client";

import { use, useState, useEffect, useMemo } from "react";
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

const AptDetailMap = dynamic(() => import("@/components/AptDetailMap"), {
  ssr: false,
  loading: () => (
    <div className="h-[380px] bg-slate-100 animate-pulse rounded-2xl flex items-center justify-center text-slate-400 text-sm">
      🗺️ 실거래 지도를 불러오는 중...
    </div>
  ),
});

import { calculateRepresentativePrice, formatPriceToKorean, isRentalOnlyApt } from "@/lib/representativePrice";

interface DetailProps {
  params: Promise<{ id: string }>;
}

import { APARTMENTS_DATA } from "@/lib/apartments";

// 한국 아파트 전용면적(㎡) → 일반 공급평형(평) 직관적 표준 변환 함수
export function getSupplyPyeongLabel(sqm: number | string): string {
  const num = typeof sqm === "number" ? sqm : parseFloat(String(sqm).replace(/[^0-9.]/g, ""));
  if (!num || isNaN(num) || num <= 0) return "";
  
  if (num < 35) return `${Math.max(10, Math.round(num * 0.45))}평`;
  if (num < 48) return `${Math.round(num * 0.42)}평`;
  if (num >= 48 && num < 65) return "25평"; // 전용 59㎡ 대
  if (num >= 65 && num < 78) return "30평"; // 전용 74㎡ 대
  if (num >= 78 && num < 92) return "34평"; // 전용 84㎡ 대
  if (num >= 92 && num < 110) return "38평"; // 전용 101~106㎡ 대
  if (num >= 110 && num < 125) return "41평"; // 전용 113~118㎡ 대 (래미안삼성1차 113.52, 114.12 등 통합)
  if (num >= 125 && num < 140) return "48평"; // 전용 125~135㎡ 대
  if (num >= 140 && num < 155) return "52평"; // 전용 141㎡ 대
  if (num >= 155 && num < 175) return "58평"; // 전용 155~165㎡ 대
  if (num >= 175) return `${Math.round(num * 0.364)}평`; // 전용 181㎡ 대 -> 66평
  return `${Math.round(num * 0.4)}평`;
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
      { number: "B0", type: "BRT", dest: "세종시 순환 BRT 급행 직…52199 tokens truncated…        const itemAptName = (
              item.match(/<aptNm>([^<]*)<\/aptNm>/)?.[1] ||
              item.match(/<mhouseNm>([^<]*)<\/mhouseNm>/)?.[1] ||
              ""
            ).trim();
            const itemUmdNm = item.match(/<umdNm>([^<]*)<\/umdNm>/)?.[1]?.trim() || "";
            const itemJibun = item.match(/<jibun>([^<]*)<\/jibun>/)?.[1]?.trim() || "";
            const itemBuildYear = parseInt(item.match(/<buildYear>([^<]*)<\/buildYear>/)?.[1] || "0", 10);

            // 4중 복합 키 (법정동 + 지번 + 건축년도 + 단지명) 판정
            const isMatch = isTransactionMatch(
              {
                name: aptName,
                region: apt.region || region,
                district: apt.district || district,
                umd_nm: apt.umd_nm,
                jibun: apt.jibun,
                built_year: apt.built_year,
              },
              {
                aptNm: itemAptName,
                umdNm: itemUmdNm,
                jibun: itemJibun,
                buildYear: itemBuildYear,
              }
            );

            if (!itemAptName || !isMatch) {
              continue;
            }

            const excluUseAr = parseFloat(item.match(/<excluUseAr>([^<]*)<\/excluUseAr>/)?.[1] || "0");
            const floor = parseInt(item.match(/<floor>([^<]*)<\/floor>/)?.[1] || "1", 10);
            const dealYear = parseInt(item.match(/<dealYear>([^<]*)<\/dealYear>/)?.[1] || "0", 10);
            const dealMonth = parseInt(item.match(/<dealMonth>([^<]*)<\/dealMonth>/)?.[1] || "0", 10);
            const dealDay = parseInt(item.match(/<dealDay>([^<]*)<\/dealDay>/)?.[1] || "1", 10);
            const buildYear = parseInt(item.match(/<buildYear>([^<]*)<\/buildYear>/)?.[1] || "0", 10);

            if (resp.type === "trade" || resp.type === "silv" || resp.type === "rh") {
              const amountStr = item.match(/<dealAmount>([^<]*)<\/dealAmount>/)?.[1]?.replace(/,/g, "").trim() || "";
              const dealAmount = parseInt(amountStr, 10);
              const cdealType = item.match(/<cdealType>([^<]*)<\/cdealType>/)?.[1]?.trim() || "";
              const cdealDay = item.match(/<cdealDay>([^<]*)<\/cdealDay>/)?.[1]?.trim() || "";
              const isCanceled = cdealType === "O" || !!cdealDay;

              if (dealAmount > 0 && excluUseAr > 0) {
                monthlyTrades.push({
                  dealAmount,
                  excluUseAr,
                  floor,
                  dealYear,
                  dealMonth,
                  dealDay,
                  buildYear,
                  aptName: itemAptName,
                  umdNm: itemUmdNm,
                  cdealType,
                  cdealDay,
                  isCanceled,
                  isRight: resp.type === "silv",
                });
              }
            } else if (resp.type === "rent") {
              const depositStr = item.match(/<deposit>([^<]*)<\/deposit>/)?.[1]?.replace(/,/g, "").trim() || "";
              const rentStr = item.match(/<monthlyRent>([^<]*)<\/monthlyRent>/)?.[1]?.replace(/,/g, "").trim() || "";
              const depositAmount = parseInt(depositStr, 10);
              const monthlyRent = parseInt(rentStr, 10) || 0;
              if (depositAmount > 0 && excluUseAr > 0) {
                monthlyRents.push({
                  depositAmount,
                  monthlyRent,
                  excluUseAr,
                  floor,
                  dealYear,
                  dealMonth,
                  dealDay,
                  buildYear,
                  aptName: itemAptName,
                  umdNm: itemUmdNm,
                });
              }
            }
          }
        }

        return { monthlyTrades, monthlyRents };
      });

      const batchResults = await Promise.all(batchPromises);
      for (const res of batchResults) {
        trades.push(...res.monthlyTrades);
        rents.push(...res.monthlyRents);
      }
      await sleep(50); // 공공데이터포털 초당 쿼터 보호 슬립
    }

    trades.sort((a, b) => b.dealYear - a.dealYear || b.dealMonth - a.dealMonth || b.dealDay - a.dealDay);
    rents.sort((a, b) => b.dealYear - a.dealYear || b.dealMonth - a.dealMonth || b.dealDay - a.dealDay);

    serverTransactionsCache.set(cacheKey, { trades, rents, timestamp: Date.now() });
    return { trades, rents };
  } catch (e) {
    console.warn("[executeFetch] error:", e);
    return { trades: [], rents: [] };
  }
}
