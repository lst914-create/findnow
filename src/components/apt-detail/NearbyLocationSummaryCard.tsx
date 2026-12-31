"use client";

import Skeleton from "@/components/apt-detail/Skeleton";
import React, { useState, useEffect } from "react";
import Link from "next/link";

interface Props {
  aptId: string;
  aptName: string;
  lat: number;
  lng: number;
  /** 시·군·구 (예: 서울 성동구) — 지역정보 "근처 보기" 링크용 */
  region?: string;
}

interface SummaryData {
  redevCount: number;
  redevTotalUnits: number;
  redevActiveStage: string;
  supplyUnits: number;
  topSupplyProject?: string;
  storeCount: number;
  topCategory: string;
  topCategoryRatio: number;
}

export function NearbyLocationSummaryCard({ aptId, aptName, lat, lng, region }: Props) {
  const [radiusKm, setRadiusKm] = useState<1 | 3>(1);
  const [data, setData] = useState<SummaryData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    const radiusM = radiusKm * 1000;

    // 상가는 요약 API에서, 정비사업·입주 물량은 아래 상세 섹션과 같은 API에서 가져와 숫자를 맞춘다.
    const getJson = (url: string) => fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    Promise.all([
      getJson(`/api/apartment/nearby-summary?aptId=${encodeURIComponent(aptId)}&radius=${radiusM}`),
      getJson(`/api/redevelopment/nearby?aptId=${encodeURIComponent(aptId)}&radius=${radiusM}`),
      getJson(`/api/supply-volume?aptId=${encodeURIComponent(aptId)}&radius=${radiusM}`),
      getJson(`/api/commercial-district?aptId=${encodeURIComponent(aptId)}&radius=${radiusM}`),
    ])
      .then(([json, redev, supply, shops]) => {
        if (cancelled) return;
        const summary = json?.data;
        if (summary) {
          const topCat = summary.top_categories?.[0];
          const zones: { stage: string; plannedUnits?: number }[] = Array.isArray(redev?.zones) ? redev.zones : [];
          const bucket = Array.isArray(supply?.byRadius) ? supply.byRadius.find((b: { radiusM: number }) => b.radiusM === radiusM) : null;
          const supplyUnits = bucket ? Number(bucket.totalUnits) || 0 : summary.supply_units;
          const unitsInRadius: { name?: string; totalUnits?: number; distanceM?: number }[] = Array.isArray(supply?.units)
            ? supply.units.filter((u: { distanceM?: number }) => (u.distanceM ?? Infinity) <= radiusM)
            : [];
          const topUnit = unitsInRadius.sort((x, y) => (y.totalUnits || 0) - (x.totalUnits || 0))[0];
          const stageOrder = ["구역지정", "조합설립 준비중", "조합설립", "사업시행인가", "관리처분인가", "착공"];
          const topStage = zones.reduce((best, z) => (stageOrder.indexOf(z.stage) > stageOrder.indexOf(best) ? z.stage : best), "");
          setData({
            redevCount: redev ? zones.length : summary.redev_count,
            redevTotalUnits: redev ? zones.reduce((sum, z) => sum + (z.plannedUnits || 0), 0) : summary.redev_planned_units,
            redevActiveStage: topStage ? `최고 ${topStage}` : "-",
            supplyUnits,
            topSupplyProject: supplyUnits > 0 ? (topUnit?.name ? `${topUnit.name} 등` : "인근 분양·입주 예정 단지") : undefined,
            storeCount: Number(shops?.totalStoreCount) || summary.store_count,
            topCategory:
              topCat?.code === "Q"
                ? "음식·카페"
                : topCat?.code === "D"
                ? "소매·쇼핑"
                : topCat?.name || "생활편의",
            topCategoryRatio: topCat?.ratio || 0,
          });
        } else {
          setData(null);
        }
      })
      .catch(() => {
        if (!cancelled) setData(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [aptId, radiusKm]);

  // 자료를 못 받았는데 0개·0세대로 적으면 없는 곳으로 읽힌다
  if (!loading && !data) return null;

  return (
    <div className="bg-gradient-to-br from-slate-900 via-slate-850 to-slate-800 rounded-3xl p-6 sm:p-7 text-white shadow-xl border border-slate-750">
      {/* 헤더 & 반경 토글 */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-5 border-b border-slate-700/60">
        <div>
          <h3 className="text-base sm:text-lg font-extrabold text-white">
            {aptName} 반경 {radiusKm}km 핵심 요약
          </h3>
          <p className="text-xs text-slate-400 mt-1">
            정비사업 계획, 향후 입주 물량, 상권 인프라를 종합 진단합니다.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl bg-slate-800 p-1 text-xs font-bold border border-slate-700">
            <button
              type="button"
              onClick={() => setRadiusKm(1)}
              className={`px-3 py-1 rounded-lg transition-all ${
                radiusKm === 1
                  ? "bg-blue-600 text-white shadow"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              1km (도보 생활권)
            </button>
            <button
              type="button"
              onClick={() => setRadiusKm(3)}
              className={`px-3 py-1 rounded-lg transition-all ${
                radiusKm === 3
                  ? "bg-blue-600 text-white shadow"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              3km (배후 상권·학군)
            </button>
          </div>
        </div>
      </div>

      {/* 3대 핵심 지표 카드 */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-5">
        {/* 1. 주변 정비사업 */}
        <div className="bg-slate-800/80 rounded-2xl p-4 border border-slate-700/60 hover:border-slate-600 transition-all flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
              <span className="font-bold flex items-center gap-1.5">
                <span>🏗️</span> 주변 정비사업
              </span>
              <span className="text-blue-400 font-semibold">반경 {radiusKm}km</span>
            </div>
            <div className="text-2xl font-black text-white">
              {loading ? <Skeleton className="h-6 w-24" /> : `${data?.redevCount ?? 0}개 구역`}
            </div>
            <p className="text-xs text-slate-300 mt-1.5">
              {data && data.redevCount > 0
                ? data.redevTotalUnits > 0
                  ? `계획 세대수 합계 약 ${data.redevTotalUnits.toLocaleString()}세대`
                  : `진행 단계 ${data.redevActiveStage}`
                : loading ? null : "인근 추진 중인 정비사업 없음"}
            </p>
          </div>
          <div className="mt-4 pt-3 border-t border-slate-700/50 flex items-center justify-between text-xs">
            <span className="text-slate-400">지자체 고시 기준</span>
            <div className="flex items-center gap-2">
              <a
                href="#nearby-redevelopment"
                className="text-blue-400 hover:text-blue-300 font-bold flex items-center gap-1 group"
              >
                <span>세부 목록</span>
                <span className="group-hover:translate-y-0.5 transition-transform">↓</span>
              </a>
              <span className="text-slate-600">/</span>
              <Link
                href="/redevelopment"
                className="text-blue-400 hover:text-blue-300 font-bold flex items-center gap-1 group"
              >
                <span>전체 지도</span>
                <span className="group-hover:translate-x-0.5 transition-transform">↗</span>
              </Link>
            </div>
          </div>
        </div>

        {/* 2. 입주 예정 물량 */}
        <div className="bg-slate-800/80 rounded-2xl p-4 border border-slate-700/60 hover:border-slate-600 transition-all flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
              <span className="font-bold flex items-center gap-1.5">
                <span>📦</span> 입주 예정 물량
              </span>
              <span className="text-emerald-400 font-semibold">인허가 기준</span>
            </div>
            <div className="text-2xl font-black text-white">
              {loading ? <Skeleton className="h-6 w-24" /> : `${data?.supplyUnits.toLocaleString() ?? 0}세대`}
            </div>
            <p className="text-xs text-slate-300 mt-1.5 truncate">
              {data?.topSupplyProject
                ? `주요 단지: ${data.topSupplyProject}`
                : loading ? null : "예정된 신규 입주가 적어요"}
            </p>
          </div>
          <div className="mt-4 pt-3 border-t border-slate-700/50 flex flex-col gap-1.5 text-xs">
            <span className="text-slate-400">청약홈 공고 기준</span>
            <div className="flex items-center gap-2">
              <a
                href="#supply-volume"
                className="text-emerald-400 hover:text-emerald-300 font-bold flex items-center gap-1 group whitespace-nowrap"
              >
                <span>연도별 물량</span>
                <span className="group-hover:translate-y-0.5 transition-transform">↓</span>
              </a>
              <span className="text-slate-600">/</span>
              <Link
                href="/subscriptions"
                className="text-emerald-400 hover:text-emerald-300 font-bold flex items-center gap-1 group whitespace-nowrap"
              >
                <span>분양 일정</span>
                <span className="group-hover:translate-x-0.5 transition-transform">↗</span>
              </Link>
            </div>
          </div>
        </div>

        {/* 3. 상권 업종 인프라 */}
        <div className="bg-slate-800/80 rounded-2xl p-4 border border-slate-700/60 hover:border-slate-600 transition-all flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
              <span className="font-bold flex items-center gap-1.5">
                <span>☕</span> 상권 인프라
              </span>
              <span className="text-orange-400 font-semibold">소상공인 SDSC</span>
            </div>
            <div className="text-2xl font-black text-white">
              {loading ? <Skeleton className="h-6 w-24" /> : `${data?.storeCount.toLocaleString() ?? 0}개 점포 확인`}
            </div>
            <p className="text-xs text-slate-300 mt-1.5">
              {data && data.storeCount > 0
                ? `최대 비중: ${data.topCategory} (${data.topCategoryRatio}%)`
                : loading ? null : "조회 반경 내 등록된 상가가 없어요"}
            </p>
          </div>
          <div className="mt-4 pt-3 border-t border-slate-700/50 flex items-center justify-between text-xs">
            {region ? (
              <Link
                href={`/regional?${new URLSearchParams({ region, lat: String(lat), lng: String(lng), from: aptName, view: "map" })}`}
                className="text-sky-300 hover:text-sky-200 font-bold"
              >
                주변 맛집·명소 지도 →
              </Link>
            ) : (
              <span className="text-slate-400">생활 편의 지수</span>
            )}
            <a
              href="#commercial-section"
              className="text-orange-400 hover:text-orange-300 font-bold flex items-center gap-1 group"
            >
              <span>업종 분포 보기</span>
              <span className="group-hover:translate-y-0.5 transition-transform">↓</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}

export default NearbyLocationSummaryCard;
