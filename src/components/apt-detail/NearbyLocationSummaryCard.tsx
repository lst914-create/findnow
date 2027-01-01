"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { INDUSTRY_CATEGORY_META, type IndustryCategoryCode } from "@/types/commercialDistrict";

interface Props {
  aptId: string;
  aptName: string;
  lat: number;
  lng: number;
  /** 시·군·구 (예: 서울 성동구) — 지역정보 "근처 보기" 링크용 */
  region?: string;
}

/** undefined: 받는 중, null: 못 받음 */
type Part<T> = T | null | undefined;
interface Redev { count: number; units: number; stage: string }
interface Supply { units: number; top?: string }
interface Shops { count: number; top: string }

const STAGES = ["구역지정", "조합설립 준비중", "조합설립", "사업시행인가", "관리처분인가", "착공"];
const getJson = (url: string) => fetch(url, { signal: AbortSignal.timeout(20000) }).then((r) => (r.ok ? r.json() : null)).catch(() => null);

/** 받는 중이거나 못 받았을 때 빈칸이나 0으로 보이지 않게 한다 */
const big = (value: Part<string>) => value === undefined
  ? <span className="animate-pulse text-base font-bold text-slate-400">불러오는 중</span>
  : value ?? <span className="text-base font-bold text-slate-400">불러오지 못했어요</span>;

export function NearbyLocationSummaryCard({ aptId, aptName, lat, lng, region }: Props) {
  const [radiusKm, setRadiusKm] = useState<1 | 3>(1);
  const key = `${aptId}:${radiusKm}`;
  const [parts, setParts] = useState<{ key: string; redev?: Redev | null; supply?: Supply | null; shops?: Shops | null }>({ key });
  // 반경을 바꾼 직후에는 이전 반경의 숫자를 보여 주지 않는다
  const { redev, supply, shops } = parts.key === key ? parts : { redev: undefined, supply: undefined, shops: undefined };

  // 아래 상세 섹션과 같은 API를 써서 숫자를 맞추고, 셋 중 먼저 온 것부터 보여 준다.
  useEffect(() => {
    let cancelled = false;
    const key = `${aptId}:${radiusKm}`;
    const put = (part: { redev?: Redev | null; supply?: Supply | null; shops?: Shops | null }) => setParts((prev) => ({ ...(prev.key === key ? prev : {}), ...part, key }));
    const radiusM = radiusKm * 1000;
    const query = `aptId=${encodeURIComponent(aptId)}&radius=${radiusM}`;

    getJson(`/api/redevelopment/nearby?${query}`).then((json) => {
      if (cancelled) return;
      if (!Array.isArray(json?.zones)) return put({ redev: null });
      const zones: { stage: string; plannedUnits?: number }[] = json.zones;
      const stage = zones.reduce((best, z) => (STAGES.indexOf(z.stage) > STAGES.indexOf(best) ? z.stage : best), "");
      put({ redev: { count: zones.length, units: zones.reduce((sum, z) => sum + (z.plannedUnits || 0), 0), stage } });
    });
    getJson(`/api/supply-volume?${query}`).then((json) => {
      if (cancelled) return;
      const bucket = Array.isArray(json?.byRadius) ? json.byRadius.find((b: { radiusM: number }) => b.radiusM === radiusM) : null;
      if (!bucket) return put({ supply: null });
      const near: { name?: string; totalUnits?: number; distanceM?: number }[] = Array.isArray(json.units)
        ? json.units.filter((u: { distanceM?: number }) => (u.distanceM ?? Infinity) <= radiusM)
        : [];
      const top = near.sort((x, y) => (y.totalUnits || 0) - (x.totalUnits || 0))[0];
      const units = Number(bucket.totalUnits) || 0;
      put({ supply: { units, top: units > 0 ? (top?.name ? `${top.name} 등` : "인근 분양·입주 예정 단지") : undefined } });
    });
    getJson(`/api/commercial-district?${query}`).then((json) => {
      if (cancelled) return;
      if (typeof json?.totalStoreCount !== "number") return put({ shops: null });
      const top = json.distribution?.[0] as { code: IndustryCategoryCode; ratio: number } | undefined;
      put({ shops: { count: json.totalStoreCount, top: top?.ratio ? `가장 많은 업종: ${INDUSTRY_CATEGORY_META[top.code].label} (${top.ratio}%)` : "" } });
    });
    return () => {
      cancelled = true;
    };
  }, [aptId, radiusKm]);

  // 셋 다 못 받았으면 카드를 숨긴다
  if (redev === null && supply === null && shops === null) return null;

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
              {big(redev && `${redev.count}개 구역`)}
            </div>
            <p className="text-xs text-slate-300 mt-1.5">
              {!redev ? null : !redev.count ? "인근 추진 중인 정비사업 없음"
                : redev.units > 0 ? `계획 세대수 합계 약 ${redev.units.toLocaleString()}세대`
                : redev.stage ? `가장 빠른 단계 ${redev.stage}` : null}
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
              {big(supply && `${supply.units.toLocaleString()}세대`)}
            </div>
            <p className="text-xs text-slate-300 mt-1.5 truncate">
              {!supply ? null : supply.top ? `주요 단지: ${supply.top}` : "예정된 신규 입주가 없어요"}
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
              <span className="text-orange-400 font-semibold">카카오 장소 기준</span>
            </div>
            <div className="text-2xl font-black text-white">
              {big(shops && `점포 ${shops.count.toLocaleString()}곳`)}
            </div>
            <p className="text-xs text-slate-300 mt-1.5">
              {shops ? shops.top || "반경 안에 등록된 점포가 없어요" : null}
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
