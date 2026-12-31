"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { DataSourceBadge } from "@/components/DataSourceBadge";
import type { SupplyVolumeResponse, SupplyUnit } from "@/types/supplyVolume";

interface Props {
  aptId: string;
  aptName: string;
}

export function SupplyVolumeSection({ aptId, aptName }: Props) {
  const [radius, setRadius] = useState<number>(1000);
  const [data, setData] = useState<SupplyVolumeResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetch(`/api/supply-volume?aptId=${encodeURIComponent(aptId)}&radius=${radius}`)
      .then((res) => {
        if (!res.ok) throw new Error("Fetch failed");
        return res.json();
      })
      .then((json: SupplyVolumeResponse) => {
        if (!cancelled) {
          setData(json);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setData(null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [aptId, radius]);

  // 해당 반경에 속하는 집계 찾기
  const radiusData = data?.byRadius?.find((r) => r.radiusM === radius) ?? data?.byRadius?.[0];
  const periods = radiusData?.byPeriod ?? [];
  // 목록도 위 숫자와 같은 반경 안의 단지만 보여 준다
  const units: SupplyUnit[] = (data?.units ?? []).filter((u) => u.distanceM <= radius);
  const totalUnits = radiusData?.totalUnits ?? units.reduce((acc, u) => acc + u.totalUnits, 0);
  const maxPeriodUnits = Math.max(...periods.map((p) => p.totalUnits), 1);

  return (
    <div id="supply-volume" className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden scroll-mt-24">
      {/* Header */}
      <div className="px-6 pt-5 pb-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-extrabold text-slate-800 text-base flex items-center gap-1.5 whitespace-nowrap">
              <span>📦</span> 연도별 입주 예정 물량 분석
            </h3>
            <div className="flex items-center gap-1.5 flex-wrap">
              {!loading && <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-600 whitespace-nowrap">
                {`총 ${totalUnits.toLocaleString()}세대`}
              </span>}
            </div>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            {aptName} 주변 아파트 인허가·청약홈 분양 기준 앞으로 입주할 물량입니다. 시기가 공고되지 않은 곳은 시기 미정으로 적습니다.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 w-full sm:w-auto">
          <div className="flex items-center justify-between sm:justify-start gap-2.5">
            {/* 반경 선택 */}
            <div className="inline-flex rounded-xl bg-slate-100 p-0.5 text-xs font-medium shrink-0">
              {[1000, 2000, 3000].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRadius(r)}
                  className={`px-2.5 py-1 rounded-lg transition-colors whitespace-nowrap ${radius === r
                      ? "bg-white text-slate-900 font-bold shadow-sm"
                      : "text-slate-500 hover:text-slate-800"
                    }`}
                >
                  {`${r / 1000}km`}
                </button>
              ))}
            </div>

            <Link
              href="/subscriptions"
              className="text-xs font-bold text-emerald-600 hover:text-emerald-700 bg-emerald-50 hover:bg-emerald-100/70 px-3 py-1.5 rounded-xl transition-colors flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <span>분양·청약 캘린더</span>
              <span>↗</span>
            </Link>
          </div>

          <div className="w-full sm:w-auto flex justify-start sm:justify-end mt-1 sm:mt-0">
            <DataSourceBadge provider="RONE_APPLY" meta={data?.meta} />
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="p-6">
        {loading ? (
          <div className="space-y-3">
            <div className="h-28 bg-slate-50 rounded-2xl animate-pulse" />
            <div className="h-16 bg-slate-50 rounded-2xl animate-pulse" />
          </div>
        ) : periods.length === 0 && units.length === 0 ? (
          <div className="py-12 text-center">
            <div className="text-3xl mb-2">📋</div>
            <p className="text-sm font-bold text-slate-700">반경 {(radius / 1000).toFixed(1)}km 내 대규모 입주 예정 물량이 없습니다</p>
            <p className="text-xs text-slate-400 mt-1">
              청약홈 공고와 정비사업 계획에서 확인된 물량 기준입니다.
            </p>
            <Link
              href="/subscriptions"
              className="mt-4 inline-flex items-center gap-1.5 text-xs font-bold text-emerald-600 bg-emerald-50 px-4 py-2 rounded-xl hover:bg-emerald-100 transition-colors"
            >
              전체 분양·청약 일정 보기 ↗
            </Link>
          </div>
        ) : (
          <div className="space-y-6">
            {/* 연도·분기별 공급 막대그래프 */}
            {periods.length > 0 && (
              <div>
                <h4 className="text-xs font-bold text-slate-600 mb-3 flex items-center justify-between">
                  <span>연도·시기별 공급 세대수 추이</span>
                  <span className="text-slate-400 font-normal">기준: 청약홈 및 지자체 인허가</span>
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {periods.map((item) => {
                    const pct = Math.round((item.totalUnits / maxPeriodUnits) * 100);
                    return (
                      <div
                        key={item.period}
                        className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100 flex flex-col justify-between"
                      >
                        <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
                          <span className="font-bold text-slate-800">{item.period}</span>
                          <span className="font-extrabold text-blue-600">
                            {item.totalUnits.toLocaleString()}세대
                          </span>
                        </div>
                        <div className="h-2.5 w-full bg-slate-200 rounded-full overflow-hidden mb-2">
                          <div
                            className="h-full bg-blue-600 rounded-full transition-all duration-500"
                            style={{ width: `${Math.max(pct, 8)}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-slate-400">
                          <span>분양 {item.saleUnits.toLocaleString()}</span>
                          {item.rentalUnits > 0 && <span>임대 {item.rentalUnits.toLocaleString()}</span>}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 주요 입주 예정 단지 목록 */}
            {units.length > 0 && (
              <div>
                <h4 className="text-xs font-bold text-slate-600 mb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                  <span className="whitespace-nowrap">주요 입주 예정 단지</span>
                  <span className="text-slate-400 font-normal text-[11px] sm:text-xs">단지명을 클릭하면 상세 정보를 확인하실 수 있습니다.</span>
                </h4>
                <div className="space-y-2.5">
                  {units.slice(0, 5).map((p) => (
                    <div
                      key={p.id}
                      className="p-3.5 sm:p-4 rounded-2xl bg-slate-50 hover:bg-slate-100/80 border border-slate-100 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 text-xs group"
                    >
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between sm:justify-start gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <Link
                              href={`/search?q=${encodeURIComponent(p.name)}`}
                              className="font-extrabold text-slate-900 text-sm hover:text-blue-600 transition-colors truncate"
                            >
                              {p.name}
                            </Link>
                            <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-600 font-semibold text-[10px] shrink-0 whitespace-nowrap">
                              {p.supplyType}
                            </span>
                          </div>
                          {/* 모바일: 상단 우측에 세대수 3분류 표시 */}
                          <div className="sm:hidden text-right shrink-0 whitespace-nowrap">
                            {p.noticeType === "무순위" ? (
                              /* 줍줍/잔여만 있는 단지 */
                              <>
                                <div className="font-extrabold text-amber-600 text-sm">
                                  {(p.remndrUnits ?? p.totalUnits).toLocaleString()}
                                  <span className="text-slate-500 text-[11px] ml-0.5 font-normal">세대</span>
                                </div>
                                <div className="text-[10px] text-amber-500 font-semibold">잔여·줍줍</div>
                              </>
                            ) : (
                              <>
                                {p.totalUnits > 0 && (
                                  <div>
                                    {p.saleUnits && p.saleUnits < p.totalUnits && (
                                      <span className="text-slate-400 text-[10px] mr-1">총</span>
                                    )}
                                    <span className="font-extrabold text-slate-900 text-sm">
                                      {p.totalUnits.toLocaleString()}
                                    </span>
                                    <span className="text-slate-500 text-[11px] ml-0.5">세대</span>
                                  </div>
                                )}
                                {p.saleUnits != null && p.saleUnits > 0 && p.saleUnits < p.totalUnits && (
                                  <div className="text-[10px] text-blue-600 font-semibold">
                                    일반분양 {p.saleUnits.toLocaleString()}세대
                                  </div>
                                )}
                                {(p.remndrUnits ?? 0) > 0 && (
                                  <div className="text-[10px] text-amber-500 font-semibold">
                                    잔여·줍줍 {(p.remndrUnits!).toLocaleString()}세대
                                  </div>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                        <div className="text-slate-500 mt-1 flex items-center gap-1.5 text-[11px] sm:text-xs whitespace-nowrap overflow-hidden text-ellipsis">
                          <span className="shrink-0">{p.expectedMoveIn ? `${p.expectedMoveIn} 입주예정` : "입주 시기 미정"}</span>
                          <span className="shrink-0">· 직선 {p.distanceM < 1000 ? `${p.distanceM}m` : `${(p.distanceM / 1000).toFixed(1)}km`}</span>
                          {p.developer && (
                            <span className="truncate">· {p.developer}</span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-3 shrink-0">
                        {/* PC 화면 세대수 3분류 표시 */}
                        <div className="hidden sm:block text-right whitespace-nowrap">
                          {p.noticeType === "무순위" ? (
                            <>
                              <div className="font-extrabold text-amber-600 text-base">
                                {(p.remndrUnits ?? p.totalUnits).toLocaleString()}
                                <span className="text-slate-500 ml-0.5 font-normal text-sm">세대</span>
                              </div>
                              <div className="text-[11px] text-amber-500 font-semibold">잔여·줍줍</div>
                            </>
                          ) : (
                            <>
                              {p.totalUnits > 0 && (
                                <div>
                                  {p.saleUnits && p.saleUnits < p.totalUnits && (
                                    <span className="text-slate-400 text-xs mr-1">총</span>
                                  )}
                                  <span className="font-extrabold text-slate-900 text-base">
                                    {p.totalUnits.toLocaleString()}
                                  </span>
                                  <span className="text-slate-500 ml-0.5">세대</span>
                                </div>
                              )}
                              {p.saleUnits != null && p.saleUnits > 0 && p.saleUnits < p.totalUnits && (
                                <div className="text-[11px] text-blue-600 font-semibold">
                                  일반분양 {p.saleUnits.toLocaleString()}세대
                                </div>
                              )}
                              {(p.remndrUnits ?? 0) > 0 && (
                                <div className="text-[11px] text-amber-500 font-semibold">
                                  잔여·줍줍 {(p.remndrUnits!).toLocaleString()}세대
                                </div>
                              )}
                            </>
                          )}
                        </div>
                        <Link
                          href={`/subscriptions?q=${encodeURIComponent(p.name)}${p.applyId ? `&id=${encodeURIComponent(p.applyId)}` : ""}&status=all`}
                          className="w-full sm:w-auto text-center px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 hover:text-slate-900 font-bold hover:border-slate-300 transition-all text-xs whitespace-nowrap shadow-2xs"
                        >
                          분양정보 ↗
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
export default SupplyVolumeSection;
