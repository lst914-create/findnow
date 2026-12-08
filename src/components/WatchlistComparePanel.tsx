/**
 * P2: 관심 단지 & 단지 비교 플로팅 패널 컴포넌트
 *
 * - 우하단 고정 FAB (관심단지 N개 배지)
 * - 슬라이드업 패널: 관심 단지 목록 + 비교 단지 선택
 * - 비교 모드: 최대 3개 단지 나란히 비교
 */

"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useWatchlist, clearCompare, removeFromWatchlist, removeFromCompare, setAlertEnabled, updateWatchlistPriceBaseline } from "@/lib/watchlistStore";
import { APARTMENTS_DATA } from "@/lib/apartments";
import type { CompareCategory } from "@/types/watchlist";
import { MAX_COMPARE_COUNT } from "@/types/watchlist";
import { getStoredUser } from "@/lib/authStore";
import { hasProAccess } from "@/lib/planAccess";

const COMPARE_CATEGORIES: CompareCategory[] = [
  "기본정보", "가격·시세", "단지시설", "교통·역세권", "학군", "주변정비사업", "상권",
];

type PanelTab = "watchlist" | "compare";

type CompareTransaction = {
  dealYear?: number;
  dealMonth?: number;
  dealDay?: number;
  excluUseAr?: number;
  dealAmount?: number;
  isCanceled?: boolean;
};

type CompareInfrastructure = {
  subways?: Array<{ name: string; distanceMeters: number; walkMinutes: number }>;
  schools?: Array<{ name: string; type: string; distanceMeters: number; walkMinutes: number }>;
};

type CompareResource = {
  trades: CompareTransaction[];
  infrastructure: CompareInfrastructure | null;
};

const COMPARE_COLORS = ["#4f46e5", "#e11d48", "#059669"];

function transactionMonth(trade: CompareTransaction) {
  const year = Number(trade.dealYear || 0);
  const month = Number(trade.dealMonth || 0);
  return year > 0 && month > 0 ? `${year}${String(month).padStart(2, "0")}` : "";
}

function closestArea(areas: number[], target: number) {
  return [...areas].sort((a, b) => Math.abs(a - target) - Math.abs(b - target))[0] || target;
}

function formatPrice(amount: number) {
  return amount >= 10000 ? `${(amount / 10000).toFixed(1)}억` : `${Math.round(amount).toLocaleString()}만원`;
}

export default function WatchlistComparePanel() {
  const {
    watchlist,
    compareState,
    watchlistCount,
    compareCount,
  } = useWatchlist();

  const [panelOpen, setPanelOpen] = useState(false);
  const [tab, setTab] = useState<PanelTab>("watchlist");
  const [proAccess, setProAccess] = useState(false);
  const [alertMessage, setAlertMessage] = useState("");
  const [compareResources, setCompareResources] = useState<Record<string, CompareResource>>({});
  const [compareLoading, setCompareLoading] = useState(false);
  const [areaSelections, setAreaSelections] = useState<Record<string, number>>({});

  const togglePriceAlert = async (item: (typeof watchlist)[number]) => {
    if (!proAccess) return;
    if (item.alertEnabled) {
      setAlertEnabled(item.aptId, false);
      setAlertMessage("가격 변동 알림을 껐습니다.");
      return;
    }
    if (!("Notification" in window)) {
      setAlertMessage("이 브라우저는 알림을 지원하지 않습니다.");
      return;
    }
    const permission = Notification.permission === "granted"
      ? "granted"
      : await Notification.requestPermission();
    if (permission !== "granted") {
      setAlertMessage("브라우저 알림 권한을 허용해야 사용할 수 있습니다.");
      return;
    }
    setAlertEnabled(item.aptId, true);
    const apt = APARTMENTS_DATA.find((a) => a.id === item.aptId);
    const currentPrice = apt ? Math.round(((apt.price_min || 0) + (apt.price_max || 0)) / 2) : 0;
    if (currentPrice && item.priceAtSave && currentPrice !== item.priceAtSave) {
      const delta = currentPrice - item.priceAtSave;
      new Notification(`${item.aptName} 가격 정보 변경`, {
        body: `저장 시점 대비 ${delta > 0 ? "상승" : "하락"}했습니다. 현재 기준 ${(currentPrice / 10000).toFixed(1)}억`,
      });
    }
    if (currentPrice) updateWatchlistPriceBaseline(item.aptId, currentPrice);
    setAlertMessage("알림을 켰습니다. 앱에 다시 방문하면 저장 시점 대비 가격 변화를 확인합니다.");
  };

  useEffect(() => {
    const syncPlan = () => setProAccess(hasProAccess(getStoredUser()));
    syncPlan();
    window.addEventListener("chajwo-auth-change", syncPlan);
    window.addEventListener("storage", syncPlan);
    return () => {
      window.removeEventListener("chajwo-auth-change", syncPlan);
      window.removeEventListener("storage", syncPlan);
    };
  }, []);

  useEffect(() => {
    if (!panelOpen || !proAccess || !watchlist.length || !("Notification" in window) || Notification.permission !== "granted") return;
    for (const item of watchlist) {
      if (!item.alertEnabled) continue;
      const apt = APARTMENTS_DATA.find((a) => a.id === item.aptId);
      const currentPrice = apt ? Math.round(((apt.price_min || 0) + (apt.price_max || 0)) / 2) : 0;
      if (!currentPrice || !item.priceAtSave || currentPrice === item.priceAtSave) continue;
      const delta = currentPrice - item.priceAtSave;
      new Notification(`${item.aptName} 가격 정보 변경`, {
        body: `저장 시점 대비 ${delta > 0 ? "상승" : "하락"}했습니다. 현재 기준 ${(currentPrice / 10000).toFixed(1)}억`,
      });
      updateWatchlistPriceBaseline(item.aptId, currentPrice);
    }
  }, [panelOpen, proAccess, watchlist]);

  // 비교 단지 데이터 조회
  const visibleCompareLimit = proAccess ? MAX_COMPARE_COUNT : 2;
  const compareApts = compareState.selectedIds
    .slice(0, visibleCompareLimit)
    .map((id) => APARTMENTS_DATA.find((a) => a.id === id))
    .filter(Boolean) as (typeof APARTMENTS_DATA)[0][];
  const compareAptKey = compareApts.map((apt) => apt.id).join(",");

  useEffect(() => {
    if (!panelOpen || tab !== "compare" || !compareAptKey) return;
    const controller = new AbortController();
    setCompareLoading(true);
    const apartments = compareAptKey.split(",")
      .map((id) => APARTMENTS_DATA.find((apt) => apt.id === id))
      .filter((apt): apt is (typeof APARTMENTS_DATA)[number] => Boolean(apt));

    Promise.all(apartments.map(async (apt) => {
      const historyPromise = fetch(`/api/transactions?aptId=${encodeURIComponent(apt.id)}`, { signal: controller.signal })
        .then((response) => response.ok ? response.json() : null)
        .catch(() => null);
      const infrastructurePromise = apt.lat && apt.lng
        ? fetch(`/api/infra-summary?lat=${apt.lat}&lng=${apt.lng}`, { signal: controller.signal })
          .then((response) => response.ok ? response.json() : null)
          .catch(() => null)
        : Promise.resolve(null);
      const [history, infrastructure] = await Promise.all([historyPromise, infrastructurePromise]);
      return {
        id: apt.id,
        resource: {
          trades: Array.isArray(history?.trades) ? history.trades as CompareTransaction[] : [],
          infrastructure: infrastructure && !infrastructure.error ? infrastructure as CompareInfrastructure : null,
        },
      };
    })).then((results) => {
      setCompareResources((previous) => {
        const next = { ...previous };
        for (const result of results) next[result.id] = result.resource;
        return next;
      });
      setAreaSelections((previous) => {
        const next = { ...previous };
        for (const apt of apartments) {
          if (next[apt.id]) continue;
          const trades = results.find((result) => result.id === apt.id)?.resource.trades || [];
          const options = [...new Set(trades.filter((trade) => !trade.isCanceled).map((trade) => Number(trade.excluUseAr)).filter((area) => area > 0))];
          next[apt.id] = options.length ? closestArea(options, Number(apt.area_sqm || options[0])) : Number(apt.area_sqm || 0);
        }
        return next;
      });
    }).finally(() => {
      if (!controller.signal.aborted) setCompareLoading(false);
    });

    return () => controller.abort();
  }, [panelOpen, tab, compareAptKey]);

  const compareChart = useMemo(() => {
    const current = new Date();
    const months = Array.from({ length: 60 }, (_, index) => {
      const date = new Date(current.getFullYear(), current.getMonth() - 59 + index, 1);
      return `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}`;
    });
    const monthRows = new Map(months.map((month) => [month, { month: `${month.slice(0, 4)}.${month.slice(4)}` } as Record<string, string | number> ]));
    for (const apt of compareApts) {
      const selectedArea = areaSelections[apt.id] || Number(apt.area_sqm || 0);
      const candidates = (compareResources[apt.id]?.trades || []).filter((trade) => {
        const area = Number(trade.excluUseAr || 0);
        return !trade.isCanceled && area > 0 && Number(trade.dealAmount || 0) > 0;
      });
      const targetArea = selectedArea || closestArea(candidates.map((trade) => Number(trade.excluUseAr || 0)), 0);
      const areas = [...new Set(candidates.map((trade) => Number(trade.excluUseAr || 0)))];
      const actualArea = areas.length ? closestArea(areas, targetArea) : targetArea;
      const tolerance = Math.max(2.5, actualArea * 0.06);
      const selectedTrades = candidates.filter((trade) => Math.abs(Number(trade.excluUseAr) - actualArea) <= tolerance);
      const monthly = new Map<string, number[]>();
      for (const trade of selectedTrades) {
        const month = transactionMonth(trade);
        if (!monthRows.has(month)) continue;
        const list = monthly.get(month) || [];
        list.push(Number(trade.dealAmount));
        monthly.set(month, list);
      }
      for (const [month, prices] of monthly) {
        const row = monthRows.get(month);
        if (row) row[apt.id] = Math.round(prices.reduce((sum, price) => sum + price, 0) / prices.length);
      }
    }
    return [...monthRows.values()];
  }, [compareApts, compareResources, areaSelections]);

  if (watchlistCount === 0 && compareCount === 0) return null;

  return (
    <>
      {/* FAB 버튼 */}
      <div className="fixed bottom-20 right-4 z-40 flex flex-col items-end gap-2">
        {/* 비교 FAB */}
        {compareCount > 0 && (
          <button
            onClick={() => { setTab("compare"); setPanelOpen(true); }}
            className="flex items-center gap-2 bg-indigo-600 text-white text-sm font-bold px-4 py-2.5 rounded-full shadow-lg hover:bg-indigo-700 transition-all active:scale-95"
          >
            <span>⚖️ 비교</span>
            <span className="bg-white text-indigo-600 rounded-full w-5 h-5 flex items-center justify-center text-xs font-extrabold">
              {compareCount}
            </span>
          </button>
        )}

        {/* 관심단지 FAB */}
        <button
          onClick={() => { setTab("watchlist"); setPanelOpen(true); }}
          className="flex items-center gap-2 bg-rose-500 text-white text-sm font-bold px-4 py-2.5 rounded-full shadow-lg hover:bg-rose-600 transition-all active:scale-95"
        >
          <span>❤️ 관심단지</span>
          <span className="bg-white text-rose-500 rounded-full w-5 h-5 flex items-center justify-center text-xs font-extrabold">
            {watchlistCount}
          </span>
        </button>
      </div>

      {/* 슬라이드업 패널 */}
      {panelOpen && (
        <>
          {/* 배경 오버레이 */}
          <div
            className="fixed inset-0 bg-black/30 z-40 backdrop-blur-sm"
            onClick={() => setPanelOpen(false)}
          />

          <div className="fixed bottom-0 left-0 right-0 z-50 bg-white rounded-t-3xl shadow-2xl max-h-[80vh] flex flex-col">
            {/* 핸들 */}
            <div className="flex justify-center pt-3 pb-1">
              <div className="w-10 h-1 rounded-full bg-slate-200" />
            </div>

            {/* 헤더 + 탭 */}
            <div className="px-5 pb-3 flex items-center justify-between">
              <div className="flex gap-1">
                <button
                  onClick={() => setTab("watchlist")}
                  className={`px-4 py-1.5 rounded-full text-sm font-bold transition-all ${
                    tab === "watchlist"
                      ? "bg-rose-500 text-white"
                      : "text-slate-400 hover:text-slate-600"
                  }`}
                >
                  ❤️ 관심단지 {watchlistCount}
                </button>
                {compareCount > 0 && (
                  <button
                    onClick={() => setTab("compare")}
                    className={`px-4 py-1.5 rounded-full text-sm font-bold transition-all ${
                      tab === "compare"
                        ? "bg-indigo-600 text-white"
                        : "text-slate-400 hover:text-slate-600"
                    }`}
                  >
                    ⚖️ 비교 {Math.min(compareCount, visibleCompareLimit)}/{visibleCompareLimit}
                  </button>
                )}
              </div>
              <button
                onClick={() => setPanelOpen(false)}
                className="text-slate-300 hover:text-slate-500 text-xl leading-none"
              >
                ✕
              </button>
            </div>

            {/* 콘텐츠 */}
            <div className="flex-1 overflow-y-auto px-5 pb-6">

              {/* ── 관심단지 탭 ── */}
              {tab === "watchlist" && (
                <div className="space-y-3">
                  {proAccess && <p className="text-xs text-slate-500">브라우저 알림 · 앱 방문 시 저장 기준가와 현재 표시 가격을 비교합니다. 실시간·카카오톡 알림은 제공하지 않습니다.</p>}
                  {alertMessage && <p role="status" className="text-xs font-medium text-indigo-600">{alertMessage}</p>}
                  {watchlist.length === 0 ? (
                    <div className="text-center text-slate-400 py-10 text-sm">
                      <div className="text-3xl mb-2">💔</div>
                      관심 단지가 없습니다.<br />단지 카드의 ❤️ 버튼으로 추가하세요.
                    </div>
                  ) : (
                    watchlist.map((item) => (
                      <div
                        key={item.aptId}
                        className="flex items-center justify-between bg-slate-50 rounded-2xl px-4 py-3 border border-slate-100"
                      >
                        <Link
                          href={`/apt/${item.aptId}`}
                          onClick={() => setPanelOpen(false)}
                          className="flex-1 min-w-0"
                        >
                          <div className="font-bold text-slate-800 text-sm truncate">{item.aptName}</div>
                          <div className="text-xs text-slate-400 mt-0.5">{item.region} {item.district}</div>
                          {item.priceAtSave && (
                            <div className="text-xs text-rose-500 font-medium mt-0.5">
                              저장 시 시세 {(item.priceAtSave / 10000).toFixed(1)}억
                            </div>
                          )}
                        </Link>
                        <div className="ml-3 flex items-center gap-2">
                          {proAccess && <button type="button" onClick={() => void togglePriceAlert(item)} className={`rounded-lg px-2 py-1 text-[11px] font-bold ${item.alertEnabled ? "bg-indigo-100 text-indigo-700" : "bg-white text-slate-500 border border-slate-200"}`} aria-pressed={item.alertEnabled}>{item.alertEnabled ? "🔔 알림 켬" : "알림 켜기"}</button>}
                          <button onClick={() => removeFromWatchlist(item.aptId)} className="text-slate-300 hover:text-red-400 transition-colors text-lg" title="관심단지 삭제">×</button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* ── 비교 탭 ── */}
              {tab === "compare" && (
                <div>
                  {!proAccess && (
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-100 bg-indigo-50 p-4">
                      <div><p className="text-sm font-extrabold text-indigo-950">무료회원은 단지 2개까지 비교할 수 있어요.</p><p className="mt-1 text-xs text-indigo-700">3개 단지 동시 비교는 PRO 기능입니다.</p></div>
                      <Link href="/pricing?role=premium" className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-extrabold text-white">PRO 혜택 보기</Link>
                    </div>
                  )}
                  {compareApts.length === 0 ? (
                    <div className="text-center text-slate-400 py-10 text-sm">
                      <div className="text-3xl mb-2">⚖️</div>
                      비교할 단지를 선택하세요.<br />무료는 2개, PRO는 최대 {MAX_COMPARE_COUNT}개 비교
                    </div>
                  ) : (
                    <>
                      {/* 비교 단지 헤더 */}
                      <div className={`grid gap-2 mb-4`}
                        style={{ gridTemplateColumns: `repeat(${compareApts.length}, 1fr)` }}
                      >
                        {compareApts.map((apt) => (
                          <div key={apt.id} className="text-center bg-indigo-50 rounded-xl p-3 relative">
                            <button
                              onClick={() => removeFromCompare(apt.id)}
                              className="absolute top-1.5 right-1.5 text-slate-300 hover:text-red-400 text-sm"
                            >
                              ×
                            </button>
                            <div className="font-bold text-indigo-900 text-xs leading-tight truncate">{apt.name}</div>
                            <div className="text-slate-400 text-[10px] mt-0.5 truncate">{apt.district}</div>
                          </div>
                        ))}
                      </div>

                      <section className="mb-4 rounded-2xl border border-slate-100 bg-white p-3">
                        <div className="mb-2 flex items-center justify-between">
                          <h3 className="text-xs font-extrabold text-slate-700">최근 60개월 매매 실거래 추이</h3>
                          <span className="text-[10px] text-slate-400">전용면적별 월 평균 · 만원</span>
                        </div>
                        {compareLoading && !compareApts.some((apt) => compareResources[apt.id]) ? (
                          <div className="flex h-40 items-center justify-center text-xs text-slate-400">실거래 이력을 불러오는 중입니다.</div>
                        ) : compareApts.some((apt) => (compareResources[apt.id]?.trades.length || 0) > 0) ? (
                          <div className="h-44 w-full">
                            <ResponsiveContainer width="100%" height="100%">
                              <LineChart data={compareChart} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                                <XAxis dataKey="month" tick={{ fontSize: 9, fill: "#94a3b8" }} tickLine={false} axisLine={false} minTickGap={24} />
                                <YAxis tickFormatter={(value: number) => (value / 10000).toFixed(0)} tick={{ fontSize: 9, fill: "#94a3b8" }} tickLine={false} axisLine={false} width={30} />
                                <Tooltip formatter={(value) => value == null ? "-" : `${formatPrice(Number(value))}`} labelFormatter={(label) => `${label}`} />
                                <Legend wrapperStyle={{ fontSize: 10 }} />
                                {compareApts.map((apt, index) => (
                                  <Line key={apt.id} type="monotone" dataKey={apt.id} name={apt.name} stroke={COMPARE_COLORS[index % COMPARE_COLORS.length]} strokeWidth={2} dot={false} connectNulls={false} />
                                ))}
                              </LineChart>
                            </ResponsiveContainer>
                          </div>
                        ) : (
                          <div className="flex h-32 items-center justify-center text-center text-xs text-slate-400">
                            {compareLoading ? "실거래 이력을 불러오는 중입니다." : "저장된 60개월 매매 이력이 없습니다."}
                          </div>
                        )}
                      </section>

                      {/* 비교 행 */}
                      <div className="space-y-2">
                        {/* 준공연도 */}
                        <CompareRow
                          label="준공연도"
                          values={compareApts.map((a) => `${a.built_year}년`)}
                        />
                        {/* 세대수 */}
                        <CompareRow
                          label="세대수"
                          values={compareApts.map((a) => `${a.household_count?.toLocaleString() ?? "-"}세대`)}
                        />
                        {/* 면적 */}
                        <div className="flex items-stretch gap-2">
                          <div className="w-20 flex-shrink-0 text-xs text-slate-400 flex items-center">전용면적</div>
                          {compareApts.map((apt) => {
                            const trades = compareResources[apt.id]?.trades || [];
                            const options = [...new Set(trades.filter((trade) => !trade.isCanceled).map((trade) => Number(trade.excluUseAr)).filter((area) => area > 0))].sort((a, b) => a - b);
                            const selected = areaSelections[apt.id] || Number(apt.area_sqm || options[0] || 0);
                            return (
                              <div key={apt.id} className="flex-1 rounded-lg bg-slate-50 px-1 py-1.5 text-center">
                                {options.length > 0 ? (
                                  <select
                                    aria-label={`${apt.name} 전용면적 선택`}
                                    value={closestArea(options, selected)}
                                    onChange={(event) => setAreaSelections((previous) => ({ ...previous, [apt.id]: Number(event.target.value) }))}
                                    className="max-w-full rounded-md border border-slate-200 bg-white px-1.5 py-1 text-[11px] font-semibold text-slate-700"
                                  >
                                    {options.map((area) => <option key={area} value={area}>{area.toFixed(2)}㎡ · {Math.round(area / 3.3058)}평</option>)}
                                  </select>
                                ) : <span className="text-xs font-semibold text-slate-700">{apt.area_sqm ? `${apt.area_sqm}㎡ · ${apt.area_pyeong}평` : "면적 정보 없음"}</span>}
                              </div>
                            );
                          })}
                        </div>
                        {/* 매매 시세 */}
                        <CompareRow
                          label="매매 시세"
                          values={compareApts.map((apt) => {
                            const selectedArea = areaSelections[apt.id] || Number(apt.area_sqm || 0);
                            const trades = (compareResources[apt.id]?.trades || []).filter((trade) => {
                              const area = Number(trade.excluUseAr || 0);
                              return !trade.isCanceled && area > 0 && Number(trade.dealAmount || 0) > 0;
                            });
                            const targetArea = selectedArea || closestArea(trades.map((trade) => Number(trade.excluUseAr || 0)), 0);
                            const availableAreas = [...new Set(trades.map((trade) => Number(trade.excluUseAr || 0)))];
                            const actualArea = availableAreas.length ? closestArea(availableAreas, targetArea) : targetArea;
                            const tolerance = Math.max(2.5, actualArea * 0.06);
                            const sameArea = trades.filter((trade) => Math.abs(Number(trade.excluUseAr) - actualArea) <= tolerance)
                              .sort((a, b) => transactionMonth(b).localeCompare(transactionMonth(a)) || Number(b.dealDay || 0) - Number(a.dealDay || 0))
                              .slice(0, 5);
                            return sameArea.length
                              ? formatPrice(sameArea.reduce((sum, trade) => sum + Number(trade.dealAmount || 0), 0) / sameArea.length)
                              : apt.price_min
                                ? `${((apt.price_min ?? 0) / 10000).toFixed(1)}~${((apt.price_max ?? 0) / 10000).toFixed(1)}억`
                                : compareLoading ? "조회 중" : "-";
                          })}
                          highlight
                        />
                        {/* 역세권 */}
                        <CompareRow
                          label="인근 역"
                          values={compareApts.map((apt) => {
                            const station = compareResources[apt.id]?.infrastructure?.subways?.[0];
                            return station ? `${station.name} · ${station.distanceMeters.toLocaleString()}m` : apt.station ? `${apt.station.split(" ")[0]} ${apt.walk_minutes ?? "-"}분` : compareLoading ? "조회 중" : "정보 없음";
                          })}
                        />
                        {/* 카카오 장소 검색으로 확인한 최근접 학교이며 공식 배정 경계와는 구분해 안내 */}
                        <CompareRow
                          label="인근 초등학교"
                          values={compareApts.map((apt) => {
                            const school = compareResources[apt.id]?.infrastructure?.schools?.find((item) => item.type === "초등학교" || item.name.includes("초등학교"));
                            return school ? `${school.name} · ${school.distanceMeters.toLocaleString()}m` : apt.school_name ?? apt.schools?.[0] ?? (compareLoading ? "조회 중" : "정보 없음");
                          })}
                        />
                      </div>

                      <button
                        onClick={clearCompare}
                        className="mt-5 w-full text-slate-400 text-xs hover:text-red-400 transition-colors"
                      >
                        비교 목록 전체 초기화
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </>
  );
}

// ── 비교 행 서브 컴포넌트 ──────────────────────────────────────

function CompareRow({
  label,
  values,
  highlight = false,
}: {
  label: string;
  values: string[];
  highlight?: boolean;
}) {
  return (
    <div className="flex items-stretch gap-2">
      <div className="w-20 flex-shrink-0 text-xs text-slate-400 flex items-center">{label}</div>
      {values.map((v, i) => (
        <div
          key={i}
          className={`flex-1 text-center text-xs font-semibold rounded-lg py-2 ${
            highlight
              ? "bg-indigo-50 text-indigo-700"
              : "bg-slate-50 text-slate-700"
          }`}
        >
          {v}
        </div>
      ))}
    </div>
  );
}
